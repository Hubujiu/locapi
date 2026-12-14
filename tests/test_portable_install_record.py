"""Validate existing install metadata and full payloads without running an installer."""
import hashlib
from pathlib import Path
import tempfile
import unittest

from test_portable_download import make_directory, HEAD
from test_portable_windows_stage import package, snapshot
from verify_windows_first_install import verify_first_install
from windows_install_record import APP_DIR, RECORD_NAME, record_bytes, record_digest


class InstallRecordTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.payload = self.root / 'payload'
        self.files = package(); make_directory(self.payload, self.files)
        self.digest = hashlib.sha256(self.files['build-manifest.json']).hexdigest()
        self.record = record_bytes(HEAD, '0.1.0', self.digest)
        self.record_hash = hashlib.sha256(self.record).hexdigest()
        self.local = self.root / 'local'; self.local.mkdir()
        self.installed = self.local / APP_DIR

    def install_fixture(self, record=True):
        make_directory(self.installed, self.files)
        if record: (self.installed / RECORD_NAME).write_bytes(self.record)

    def verify(self, digest=None):
        return verify_first_install(self.local, HEAD, '0.1.0', self.digest, self.record_hash if digest is None else digest)

    def test_old_receipt_compatible_but_new_record_requires_explicit_pin(self):
        self.install_fixture(False)
        old = verify_first_install(self.local, HEAD, '0.1.0', self.digest)
        self.assertNotIn('installRecordSha256', old)
        with self.assertRaisesRegex(ValueError, 'record missing'): self.verify()
        (self.installed / RECORD_NAME).write_bytes(self.record)
        with self.assertRaisesRegex(ValueError, 'manifest mismatch'):
            verify_first_install(self.local, HEAD, '0.1.0', self.digest)
        before = snapshot(self.local); result = self.verify()
        self.assertEqual(snapshot(self.local), before)
        self.assertEqual(result['filesIncludingManifest'], len(self.files) + 1)
        self.assertEqual(result['totalInstalledBytes'], sum(map(len, self.files.values())) + len(self.record))
        self.assertFalse(result['deletionAuthorized'])

    def test_wrong_record_tamper_and_additional_files_never_accepted(self):
        self.install_fixture()
        with self.assertRaisesRegex(ValueError, 'does not match contract'): self.verify('0' * 64)
        (self.installed / RECORD_NAME).write_bytes(record_bytes('b' * 40, '0.1.0', self.digest))
        with self.assertRaisesRegex(ValueError, 'digest mismatch'): self.verify()
        (self.installed / RECORD_NAME).write_bytes(self.record)
        (self.installed / 'foreign').write_bytes(b'not managed')
        with self.assertRaisesRegex(ValueError, 'manifest mismatch'): self.verify()
        (self.installed / 'foreign').unlink()
        (self.installed / 'LocalAPI.exe').write_bytes(b'tampered')
        with self.assertRaisesRegex(ValueError, 'manifest mismatch'): self.verify()

    def test_record_does_not_hide_pending_or_empty_foreign_directory(self):
        self.install_fixture()
        pending = self.local / (APP_DIR + '.pending'); pending.mkdir()
        with self.assertRaisesRegex(ValueError, 'Pending'): self.verify()
        pending.rmdir(); (self.installed / 'extra-empty').mkdir()
        with self.assertRaisesRegex(ValueError, 'Unexpected installed directory'): self.verify()

    def test_record_identity_changes_are_bound(self):
        self.assertEqual(record_digest(HEAD, '0.1.0', self.digest), self.record_hash)
        for args in [('b' * 40, '0.1.0', self.digest), (HEAD, '0.1.1', self.digest), (HEAD, '0.1.0', 'f' * 64)]:
            self.assertNotEqual(record_digest(*args), self.record_hash)
