from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import money, money_import, views, views_extra

router = DefaultRouter()
router.register("groups", views.GroupViewSet, basename="group")
router.register("friends", views.FriendViewSet, basename="friend")
router.register("expenses", views.ExpenseViewSet, basename="expense")

urlpatterns = [
    path("auth/register/", views.register),
    path("auth/login/", views.login),
    path("auth/me/", views.me),
    path("auth/change-password/", views.change_password),
    path("auth/logout/", views.logout),
    path("auth/password-reset/", views.password_reset_request),
    path("auth/password-reset/confirm/", views.password_reset_confirm),
    path("auth/magic-link/", views.magic_link_request),
    path("auth/magic-login/", views.magic_login),
    path("auth/invite-info/", views.invite_info),
    path("auth/config/", views_extra.auth_config),
    path("health/", views_extra.health),
    path("auth/google/", views_extra.google_login),
    path("auth/me/avatar/", views_extra.my_avatar),
    path("auth/me/notifications/", views_extra.notification_settings),
    path("avatars/<str:token>/", views_extra.serve_avatar),
    path("reminders/", views_extra.send_reminder),
    path("friends/<int:pk>/remove/", views_extra.remove_friend),
    path("groups/<int:pk>/whiteboard/", views_extra.whiteboard),
    path("stats/", views_extra.stats),
    path("categories/", views_extra.categories),
    path("notifications/", views_extra.notifications),
    path("categories/suggest/", views_extra.suggest_category),
    path("money/summary/", money.summary),
    path("budgets/", money.budgets),
    path("budgets/<int:pk>/", money.delete_budget),
    path("my-categories/", money.own_categories),
    path("my-categories/<int:pk>/", money.own_category_detail),
    path("imports/", money_import.imports),
    path("imports/<int:pk>/", money_import.import_detail),
    path("imports/<int:pk>/apply/", money_import.apply_import),
    path("imports/rows/<int:pk>/link/", money_import.link_row),
    path("income/", money_import.income_list),
    path("income/<int:pk>/", money_import.income_detail),
    path("expenses/<int:pk>/convert-shared/", money_import.convert_to_shared),
    path("expenses/<int:pk>/history/", views_extra.expense_history),
    path("expenses/<int:pk>/bill-reminder/", views_extra.bill_reminder),
    path("groups/<int:pk>/bills/", views_extra.group_bills),
    path("invites/<str:token>/", views.invite_link_info),
    path("invites/<str:token>/join/", views.invite_link_join),
    path("dashboard/", views.dashboard),
    path("payments/", views.record_payment),
    path("activity/", views.activity),
    path("", include(router.urls)),
]
