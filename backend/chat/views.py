import json
import time
import uuid
from datetime import timedelta
from functools import wraps

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.core.cache import cache
from django.core.serializers.json import DjangoJSONEncoder
from django.core.paginator import Paginator
from django.db.models import Avg, Count, Q
from django.db.models.functions import Lower, TruncDate
from django.http import JsonResponse, StreamingHttpResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from .knowledge import public_profile
from .llm import ollama_status, stream_answer
from .models import Conversation, Message, RequestLog, Visitor
from .utils import client_ip

ACTIVE_WINDOW = timedelta(minutes=5)
NEW_VISIT_GAP = timedelta(minutes=30)


def _body(request):
    try:
        return json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return {}


def _visitor(request, data=None):
    vid = (data or {}).get("visitor_id") or request.headers.get("X-Visitor-Id")
    try:
        return Visitor.objects.get(id=uuid.UUID(str(vid)))
    except (ValueError, TypeError, Visitor.DoesNotExist):
        return None


def _conv_json(c):
    return {"id": str(c.id), "title": c.title, "created_at": c.created_at, "updated_at": c.updated_at}


def _msg_json(m):
    return {
        "id": m.id,
        "role": m.role,
        "content": m.content,
        "source": m.source,
        "latency_ms": m.latency_ms,
        "created_at": m.created_at,
    }


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


@require_GET
def health(request):
    return JsonResponse({"ok": True, "llm": ollama_status()})


@require_GET
def profile(request):
    return JsonResponse(public_profile())


@csrf_exempt
@require_POST
def session(request):
    """Registers / refreshes an anonymous visitor. Each new browser = one visitor; a return after 30 min = a new visit."""
    data = _body(request)
    now = timezone.now()
    visitor = _visitor(request, data)
    if visitor is None:
        visitor = Visitor.objects.create(
            ip=client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
            referrer=str(data.get("referrer", ""))[:500],
        )
    else:
        if now - visitor.last_seen > NEW_VISIT_GAP:
            visitor.visits += 1
        visitor.last_seen = now
        visitor.ip = client_ip(request)
        visitor.save(update_fields=["visits", "last_seen", "ip"])
    return JsonResponse({"visitor_id": str(visitor.id)})


@require_GET
def conversations(request):
    visitor = _visitor(request)
    if not visitor:
        return JsonResponse({"results": []})
    qs = visitor.conversations.filter(hidden=False)[:100]
    return JsonResponse({"results": [_conv_json(c) for c in qs]})


@csrf_exempt
@require_http_methods(["GET", "DELETE", "PATCH"])
def conversation_detail(request, conv_id):
    visitor = _visitor(request)
    try:
        conv = Conversation.objects.get(id=conv_id, visitor=visitor, hidden=False)
    except (Conversation.DoesNotExist, ValueError):
        return JsonResponse({"error": "Not found"}, status=404)
    if request.method == "DELETE":
        conv.hidden = True
        conv.save(update_fields=["hidden"])
        return JsonResponse({"ok": True})
    if request.method == "PATCH":
        title = str(_body(request).get("title", "")).strip()[:120]
        if title:
            conv.title = title
            conv.save(update_fields=["title", "updated_at"])
        return JsonResponse(_conv_json(conv))
    return JsonResponse({**_conv_json(conv), "messages": [_msg_json(m) for m in conv.messages.all()]})


def _rate_limited(visitor):
    key = f"rl:{visitor.id}:{int(time.time() // 60)}"
    count = cache.get_or_set(key, 0, 70)
    if count >= settings.CHAT_RATE_LIMIT_PER_MIN:
        return True
    cache.incr(key)
    return False


@csrf_exempt
@require_POST
def chat(request):
    data = _body(request)
    question = str(data.get("message", "")).strip()
    visitor = _visitor(request, data)
    if not visitor:
        return JsonResponse({"error": "Session expired, please refresh."}, status=401)
    if not question:
        return JsonResponse({"error": "Message is empty."}, status=400)
    if len(question) > 2000:
        return JsonResponse({"error": "Message is too long (max 2000 characters)."}, status=400)
    if _rate_limited(visitor):
        return JsonResponse({"error": "You're sending messages too quickly. Please wait a moment."}, status=429)

    conv = None
    if data.get("conversation_id"):
        conv = Conversation.objects.filter(id=data["conversation_id"], visitor=visitor, hidden=False).first()
    if conv is None:
        title = question if len(question) <= 60 else question[:57].rstrip() + "…"
        conv = Conversation.objects.create(visitor=visitor, title=title)

    history = list(conv.messages.order_by("-created_at")[:10])[::-1]
    Message.objects.create(conversation=conv, role="user", content=question)
    visitor.last_seen = timezone.now()
    visitor.save(update_fields=["last_seen"])

    def events():
        start = time.monotonic()
        yield json.dumps({"type": "meta", "conversation": _conv_json(conv)}, cls=DjangoJSONEncoder) + "\n"
        parts, meta = [], {"source": "fallback", "model": ""}
        try:
            for kind, payload in stream_answer(history, question):
                if kind == "token":
                    parts.append(payload)
                    yield json.dumps({"type": "token", "content": payload}) + "\n"
                else:
                    meta = payload
        finally:
            latency = int((time.monotonic() - start) * 1000)
            text = "".join(parts).strip()
            if text:
                Message.objects.create(
                    conversation=conv, role="assistant", content=text,
                    source=meta["source"], model=meta["model"], latency_ms=latency,
                )
                conv.save(update_fields=["updated_at"])
        yield json.dumps({"type": "done", "source": meta["source"], "latency_ms": latency}) + "\n"

    resp = StreamingHttpResponse(events(), content_type="application/x-ndjson")
    resp["Cache-Control"] = "no-cache"
    resp["X-Accel-Buffering"] = "no"
    return resp


# ---------------------------------------------------------------------------
# Admin API (Django session auth, staff only)
# ---------------------------------------------------------------------------


def staff_required(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        if not (request.user.is_authenticated and request.user.is_staff):
            return JsonResponse({"error": "Unauthorized"}, status=401)
        return view(request, *args, **kwargs)

    return wrapper


@ensure_csrf_cookie
@require_GET
def admin_me(request):
    u = request.user
    if u.is_authenticated and u.is_staff:
        return JsonResponse({"authenticated": True, "username": u.get_username()})
    return JsonResponse({"authenticated": False})


@require_POST
def admin_login(request):
    data = _body(request)
    user = authenticate(request, username=data.get("username", ""), password=data.get("password", ""))
    if user is None or not user.is_staff:
        return JsonResponse({"error": "Invalid credentials"}, status=400)
    login(request, user)
    return JsonResponse({"authenticated": True, "username": user.get_username()})


@require_POST
def admin_logout(request):
    logout(request)
    return JsonResponse({"ok": True})


def _page(request, qs, serialize, per_page=25):
    page = Paginator(qs, per_page).get_page(request.GET.get("page", 1))
    return JsonResponse({
        "results": [serialize(o) for o in page.object_list],
        "page": page.number,
        "pages": page.paginator.num_pages,
        "count": page.paginator.count,
    })


@staff_required
@require_GET
def admin_stats(request):
    now = timezone.now()
    today = timezone.localdate()
    days = int(request.GET.get("days", 14))
    since = now - timedelta(days=days - 1)
    since = since.replace(hour=0, minute=0, second=0, microsecond=0)

    user_msgs = Message.objects.filter(role="user")
    bot_msgs = Message.objects.filter(role="assistant")

    def daily(qs, field="created_at"):
        rows = (
            qs.filter(**{f"{field}__gte": since})
            .annotate(day=TruncDate(field))
            .values("day")
            .annotate(n=Count("pk"))
        )
        return {r["day"]: r["n"] for r in rows}

    req_d, q_d, v_d = daily(RequestLog.objects.all()), daily(user_msgs), daily(Visitor.objects.all(), "first_seen")
    series = []
    for i in range(days):
        d = (since + timedelta(days=i)).date()
        series.append({"date": d.isoformat(), "requests": req_d.get(d, 0), "questions": q_d.get(d, 0), "visitors": v_d.get(d, 0)})

    top_questions = (
        user_msgs.annotate(q=Lower("content")).values("q").annotate(count=Count("id")).order_by("-count")[:8]
    )
    sources = bot_msgs.values("source").annotate(count=Count("id"))
    status_groups = RequestLog.objects.filter(created_at__gte=since).aggregate(
        ok=Count("id", filter=Q(status__lt=400)),
        client_err=Count("id", filter=Q(status__gte=400, status__lt=500)),
        server_err=Count("id", filter=Q(status__gte=500)),
    )
    top_paths = (
        RequestLog.objects.filter(created_at__gte=since)
        .values("path").annotate(count=Count("id"), avg=Avg("duration_ms")).order_by("-count")[:6]
    )
    recent = user_msgs.select_related("conversation").order_by("-created_at")[:8]

    return JsonResponse({
        "kpis": {
            "visitors_total": Visitor.objects.count(),
            "visitors_today": Visitor.objects.filter(first_seen__date=today).count(),
            "active_now": Visitor.objects.filter(last_seen__gte=now - ACTIVE_WINDOW).count(),
            "visits_total": sum(Visitor.objects.values_list("visits", flat=True)),
            "conversations": Conversation.objects.count(),
            "questions_total": user_msgs.count(),
            "questions_today": user_msgs.filter(created_at__date=today).count(),
            "requests_total": RequestLog.objects.count(),
            "requests_today": RequestLog.objects.filter(created_at__date=today).count(),
            "avg_latency_ms": int(bot_msgs.aggregate(a=Avg("latency_ms"))["a"] or 0),
        },
        "series": series,
        "top_questions": [{"question": r["q"], "count": r["count"]} for r in top_questions],
        "sources": {r["source"] or "unknown": r["count"] for r in sources},
        "status": status_groups,
        "top_paths": [{"path": r["path"], "count": r["count"], "avg_ms": int(r["avg"] or 0)} for r in top_paths],
        "recent_questions": [
            {"id": m.id, "content": m.content, "created_at": m.created_at, "conversation_id": str(m.conversation_id)}
            for m in recent
        ],
        "llm": ollama_status(),
    })


@staff_required
@require_GET
def admin_questions(request):
    qs = Message.objects.filter(role="user").select_related("conversation")
    if q := request.GET.get("q"):
        qs = qs.filter(content__icontains=q)
    qs = qs.order_by("-created_at")

    def ser(m):
        answer = m.conversation.messages.filter(role="assistant", created_at__gte=m.created_at).first()
        return {
            "id": m.id,
            "question": m.content,
            "answer": answer.content if answer else "",
            "source": answer.source if answer else "",
            "latency_ms": answer.latency_ms if answer else None,
            "visitor_id": str(m.conversation.visitor_id),
            "conversation_id": str(m.conversation_id),
            "created_at": m.created_at,
        }

    return _page(request, qs, ser)


@staff_required
@require_GET
def admin_requests(request):
    qs = RequestLog.objects.all()
    if m := request.GET.get("method"):
        qs = qs.filter(method=m.upper())
    if s := request.GET.get("status"):
        qs = {"2xx": qs.filter(status__lt=300), "3xx": qs.filter(status__gte=300, status__lt=400),
              "4xx": qs.filter(status__gte=400, status__lt=500), "5xx": qs.filter(status__gte=500)}.get(s, qs)
    if q := request.GET.get("q"):
        qs = qs.filter(Q(path__icontains=q) | Q(ip__icontains=q))
    return _page(request, qs, lambda r: {
        "id": r.id, "method": r.method, "path": r.path, "status": r.status, "duration_ms": r.duration_ms,
        "ip": r.ip, "user_agent": r.user_agent, "visitor_id": r.visitor_id, "created_at": r.created_at,
    })


@staff_required
@require_GET
def admin_visitors(request):
    now = timezone.now()
    qs = Visitor.objects.annotate(
        n_conversations=Count("conversations", distinct=True),
        n_questions=Count("conversations__messages", filter=Q(conversations__messages__role="user")),
    ).order_by("-last_seen")
    return _page(request, qs, lambda v: {
        "id": str(v.id), "ip": v.ip, "user_agent": v.user_agent, "referrer": v.referrer, "visits": v.visits,
        "first_seen": v.first_seen, "last_seen": v.last_seen, "active": now - v.last_seen < ACTIVE_WINDOW,
        "conversations": v.n_conversations, "questions": v.n_questions,
    })


@staff_required
@require_GET
def admin_conversation(request, conv_id):
    try:
        c = Conversation.objects.get(id=conv_id)
    except (Conversation.DoesNotExist, ValueError):
        return JsonResponse({"error": "Not found"}, status=404)
    return JsonResponse({**_conv_json(c), "visitor_id": str(c.visitor_id), "messages": [_msg_json(m) for m in c.messages.all()]})
