"""A small in-process background job: every hour, create due recurring expenses
and refresh exchange rates.

It starts with the web server (see CoreConfig.ready). Running it in several
server processes at once is safe: process_recurring claims each copy with a
conditional UPDATE, so nothing is created twice.
"""
import logging
import sys
import threading

from django.db import close_old_connections

log = logging.getLogger(__name__)

INTERVAL_SECONDS = 60 * 60
RETRY_SECONDS = 10 * 60  # while exchange rates haven't loaded, try again sooner
_started = False
_stop = threading.Event()


def run_once():
    """Returns True if everything is up to date (so the next run can wait the full hour)."""
    from .rates import have_fresh_rates, refresh_rates
    from .services import process_bill_reminders, process_recurring

    close_old_connections()
    try:
        made = process_recurring()
        if made:
            log.info("Scheduler created %s repeating expense(s)", made)
        reminded = process_bill_reminders()
        if reminded:
            log.info("Scheduler sent %s bill reminder(s)", reminded)
        if not have_fresh_rates():
            refresh_rates(force=True)
        return have_fresh_rates()
    except Exception:
        log.exception("Scheduled job failed")
        return False
    finally:
        close_old_connections()


def _loop():
    while not _stop.is_set():
        ok = run_once()
        _stop.wait(INTERVAL_SECONDS if ok else RETRY_SECONDS)


def should_start(argv=None, environ=None):
    """Only in a real server process: not in tests, migrations, shell, or runserver's file-watcher parent."""
    import os

    argv = argv if argv is not None else sys.argv
    environ = environ if environ is not None else os.environ
    from django.conf import settings

    if not settings.SPLITLY_SCHEDULER:
        return False
    prog = os.path.basename(argv[0]) if argv else ""
    if "runserver" in argv:
        # With auto-reload, Django runs a watcher parent + the real server child (RUN_MAIN=true).
        return "--noreload" in argv or environ.get("RUN_MAIN") == "true"
    return any(name in prog for name in ("gunicorn", "uvicorn", "waitress", "daphne"))


def start():
    global _started
    if _started:
        return
    _started = True
    threading.Thread(target=_loop, name="splitly-scheduler", daemon=True).start()
    log.info("Splitly scheduler started (every %s min)", INTERVAL_SECONDS // 60)
