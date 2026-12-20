from django.contrib import admin

from .models import Conversation, Message, RequestLog, Visitor


class MessageInline(admin.TabularInline):
    model = Message
    extra = 0
    readonly_fields = ("role", "content", "source", "latency_ms", "created_at")


@admin.register(Conversation)
class ConversationAdmin(admin.ModelAdmin):
    list_display = ("title", "visitor", "created_at", "updated_at", "hidden")
    inlines = [MessageInline]


@admin.register(Visitor)
class VisitorAdmin(admin.ModelAdmin):
    list_display = ("id", "ip", "visits", "first_seen", "last_seen")


@admin.register(RequestLog)
class RequestLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "method", "path", "status", "duration_ms", "ip")
    list_filter = ("method", "status")


admin.site.register(Message)
