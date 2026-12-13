"""Unit tests for DNS exact-duplicate identity helpers."""

import unittest

from dns_validation import (
    canonical_record_name,
    canonical_record_value,
    exact_duplicate_key,
    records_are_exact_duplicates,
)


class DNSRecordIdentityTestCase(unittest.TestCase):
    def test_canonical_name_case_and_trailing_dot(self):
        self.assertEqual(
            canonical_record_name("WWW.Example.COM.", "example.com"),
            "www.example.com",
        )
        self.assertEqual(
            canonical_record_name("www", "example.com"),
            "www.example.com",
        )
        self.assertEqual(canonical_record_name("@", "example.com"), "example.com")
        self.assertEqual(
            canonical_record_name("example.com.", "example.com"),
            "example.com",
        )

    def test_exact_duplicate_detection(self):
        self.assertTrue(
            records_are_exact_duplicates(
                left_name="www",
                left_type="A",
                left_value="203.0.113.10",
                left_ttl=300,
                right_name="WWW.example.com.",
                right_type="A",
                right_value="203.0.113.10",
                right_ttl=300,
                zone_name="example.com",
            )
        )
        self.assertFalse(
            records_are_exact_duplicates(
                left_name="www",
                left_type="A",
                left_value="203.0.113.10",
                left_ttl=300,
                right_name="www",
                right_type="A",
                right_value="203.0.113.11",
                right_ttl=300,
                zone_name="example.com",
            )
        )

    def test_mx_hostname_trailing_dot_normalized(self):
        left = exact_duplicate_key(
            name="@",
            record_type="MX",
            value="10 mail.example.com.",
            ttl=300,
            zone_name="example.com",
        )
        right = exact_duplicate_key(
            name="example.com",
            record_type="MX",
            value="10 mail.example.com",
            ttl=300,
            zone_name="example.com",
        )
        self.assertEqual(left, right)

    def test_aaaa_compressed_form(self):
        self.assertEqual(
            canonical_record_value("AAAA", "2001:0DB8:0000::1"),
            canonical_record_value("AAAA", "2001:db8::1"),
        )


if __name__ == "__main__":
    unittest.main()
