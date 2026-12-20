from django.urls import path

from . import views

urlpatterns = [
    path("health/", views.health),
    path("profile/", views.profile),
    path("session/", views.session),
    path("chat/", views.chat),
    path("conversations/", views.conversations),
    path("conversations/<uuid:conv_id>/", views.conversation_detail),
    path("admin/me/", views.admin_me),
    path("admin/login/", views.admin_login),
    path("admin/logout/", views.admin_logout),
    path("admin/stats/", views.admin_stats),
    path("admin/questions/", views.admin_questions),
    path("admin/requests/", views.admin_requests),
    path("admin/visitors/", views.admin_visitors),
    path("admin/conversations/<uuid:conv_id>/", views.admin_conversation),
]
