"""Unit tests for DNS exact-duplicate identity helpers."""

import unittest

from dns_validation import (
    canonical_domain_rdata,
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
            canonical_record_value("AAAA", "2001:0DB8:0000::1", "example.com"),
            canonical_record_value("AAAA", "2001:db8::1", "example.com"),
        )

    def test_cname_relative_absolute_case_apex_and_root(self):
        zone = "org.in"
        self.assertEqual(canonical_domain_rdata("www", zone), "www.org.in")
        self.assertEqual(canonical_domain_rdata("www.org.in.", zone), "www.org.in")
        self.assertEqual(canonical_domain_rdata("WWW.ORG.IN", zone), "www.org.in")
        self.assertEqual(canonical_domain_rdata("@", zone), "org.in")
        self.assertEqual(canonical_domain_rdata(".", zone), ".")
        self.assertEqual(
            exact_duplicate_key(
                name="alias-two",
                record_type="CNAME",
                value="www",
                ttl=300,
                zone_name=zone,
            ),
            exact_duplicate_key(
                name="alias-two.org.in.",
                record_type="CNAME",
                value="www.org.in.",
                ttl=300,
                zone_name=zone,
            ),
        )

    def test_ns_relative_and_absolute(self):
        zone = "example.com"
        self.assertEqual(
            canonical_record_value("NS", "ns1", zone),
            "ns1.example.com",
        )
        self.assertEqual(
            canonical_record_value("NS", "ns1.example.com.", zone),
            "ns1.example.com",
        )

    def test_ptr_relative_and_absolute(self):
        zone = "org.in"
        self.assertEqual(
            canonical_record_value("PTR", "hjbhn", zone),
            "hjbhn.org.in",
        )
        self.assertEqual(
            canonical_record_value("PTR", "hjbhn.org.in.", zone),
            "hjbhn.org.in",
        )

    def test_mx_preserves_priority_normalizes_exchange(self):
        zone = "org.in"
        self.assertEqual(
            canonical_record_value("MX", "10 mail", zone),
            "10 mail.org.in",
        )
        self.assertEqual(
            canonical_record_value("MX", "10 mail.org.in.", zone),
            "10 mail.org.in",
        )
        self.assertNotEqual(
            exact_duplicate_key(
                name="@",
                record_type="MX",
                value="10 mail.org.in.",
                ttl=300,
                zone_name=zone,
            ),
            exact_duplicate_key(
                name="@",
                record_type="MX",
                value="20 mail.org.in.",
                ttl=300,
                zone_name=zone,
            ),
        )

    def test_srv_normalizes_only_target_token(self):
        zone = "org.in"
        self.assertEqual(
            canonical_record_value("SRV", "10 5 8 7", zone),
            "10 5 8 7.org.in",
        )
        self.assertEqual(
            canonical_record_value("SRV", "10 5 8 7.org.in.", zone),
            "10 5 8 7.org.in",
        )
        self.assertEqual(
            canonical_record_value("SRV", "10 5 5060 .", zone),
            "10 5 5060 .",
        )
        self.assertNotEqual(
            exact_duplicate_key(
                name="today",
                record_type="SRV",
                value="10 5 8 7",
                ttl=300,
                zone_name=zone,
            ),
            exact_duplicate_key(
                name="today",
                record_type="SRV",
                value="10 5 9 7",
                ttl=300,
                zone_name=zone,
            ),
        )

    def test_a_aaaa_txt_caa_not_hostname_expanded(self):
        zone = "org.in"
        self.assertEqual(
            canonical_record_value("A", "192.0.2.1", zone), "192.0.2.1"
        )
        self.assertEqual(
            canonical_record_value("TXT", "hello", zone), "hello"
        )
        self.assertEqual(
            canonical_record_value("CAA", "0 issue letsencrypt.org", zone),
            "0 issue letsencrypt.org",
        )

    def test_ttl_remains_part_of_identity(self):
        zone = "example.com"
        self.assertNotEqual(
            exact_duplicate_key(
                name="www",
                record_type="A",
                value="203.0.113.10",
                ttl=300,
                zone_name=zone,
            ),
            exact_duplicate_key(
                name="www",
                record_type="A",
                value="203.0.113.10",
                ttl=60,
                zone_name=zone,
            ),
        )


if __name__ == "__main__":
    unittest.main()
