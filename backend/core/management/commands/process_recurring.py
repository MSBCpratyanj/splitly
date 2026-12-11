from django.core.management.base import BaseCommand

from core.services import process_recurring


class Command(BaseCommand):
    help = "Create due recurring expenses and refresh exchange rates. Only needed if SPLITLY_SCHEDULER=0 (then run hourly or daily)."

    def handle(self, *args, **options):
        made = process_recurring()
        self.stdout.write(self.style.SUCCESS(f"Created {made} repeating expense(s)."))
        from core.services import process_bill_reminders

        self.stdout.write(f"Sent {process_bill_reminders()} bill reminder(s).")
        from core.rates import have_fresh_rates, refresh_rates

        if not have_fresh_rates():
            ok = refresh_rates(force=True)
            self.stdout.write("Exchange rates updated." if ok else "Could not update exchange rates (will retry next run).")
