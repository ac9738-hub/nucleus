"""Tests for the AWS Lambda parse item handler."""
from __future__ import annotations

import aws_lambda_parse.handler as lambda_handler


def test_handler_uploads_failure_fragment_on_item_error(monkeypatch):
    async def fail_process_single_item(*args, **kwargs):
        raise RuntimeError('transient parser outage')

    uploads = []

    def fake_upload(bucket, run_id, key_suffix, payload):
        uploads.append((bucket, run_id, key_suffix, payload))
        return f'runs/{run_id}/items/{key_suffix}.json'

    monkeypatch.setattr(lambda_handler, 'process_single_item', fail_process_single_item)
    monkeypatch.setattr(lambda_handler, '_upload_fragment', fake_upload)

    result = lambda_handler.handler(
        {
            'bucket': 'parse-bucket',
            'run_id': 'run-1',
            'batch_type': 'file',
            'item_key': 'file__101__202',
            'item': {'courseid': '101', 'id': '202', 'name': 'lecture.pdf'},
        },
        None,
    )

    assert result == {
        'status': 'error',
        'item_key': 'file__101__202',
        's3_key': 'runs/run-1/items/file__101__202.json',
    }
    assert len(uploads) == 1
    bucket, run_id, key_suffix, fragment = uploads[0]
    assert bucket == 'parse-bucket'
    assert run_id == 'run-1'
    assert key_suffix == 'file__101__202'
    assert fragment['_meta']['batch_type'] == 'file'
    assert fragment['_meta']['courseid'] == '101'
    assert fragment['_meta']['item_id'] == '202'
    assert fragment['_meta']['skip_reason'] == 'worker_exception'
    assert fragment['_meta']['error_type'] == 'RuntimeError'
    assert 'transient parser outage' in fragment['_meta']['error']
