from datetime import datetime, timedelta, timezone

from insight_indexer.checkpoint import since_for

UTC = timezone.utc


def t(minute):
    return datetime(2026, 12, 21, 10, minute, tzinfo=UTC)


def test_first_run_reads_all():
    assert since_for(None, timedelta(minutes=2), t(30)) is None


def test_restart_falls_back_to_checkpoint():
    assert since_for(t(30), timedelta(minutes=2)) == t(28)


def test_stale_checkpoint_does_not_reread_old_batch():
    assert since_for(t(0), timedelta(minutes=2), t(50)) == t(48)
