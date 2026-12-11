from django.contrib import admin

from .models import Comment, Expense, ExpenseShare, Friendship, Group, GroupMember


class ShareInline(admin.TabularInline):
    model = ExpenseShare
    extra = 0


@admin.register(Expense)
class ExpenseAdmin(admin.ModelAdmin):
    list_display = ("description", "cost", "currency", "date", "group", "is_payment", "deleted_at")
    inlines = [ShareInline]


admin.site.register([Group, GroupMember, Friendship, Comment])
