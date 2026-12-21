"""Quick unit tests for the page-range parser. Run: python -m unittest test_pdf_tools"""

import unittest

from pdf_tools import ToolError, expand_ranges, parse_page_ranges, ranges_label


class PageRangeTests(unittest.TestCase):
    def test_basic(self):
        self.assertEqual(parse_page_ranges("1-3, 5", 5), [(1, 3), (5, 5)])
        self.assertEqual(expand_ranges(parse_page_ranges("1-3, 5", 5)), [1, 2, 3, 5])

    def test_spaces_dashes_and_trailing_commas(self):
        self.assertEqual(parse_page_ranges("  2 - 4 ,, 1 ,", 4), [(2, 4), (1, 1)])
        self.assertEqual(parse_page_ranges("1\u20133", 3), [(1, 3)])  # en dash from phone keyboards

    def test_duplicates_kept_in_order(self):
        self.assertEqual(expand_ranges(parse_page_ranges("3, 1, 3", 3)), [3, 1, 3])

    def test_label(self):
        self.assertEqual(ranges_label(parse_page_ranges("1-3, 5", 5)), "1-3_5")
        self.assertEqual(ranges_label([(i, i) for i in range(1, 40)]), "selection")

    def assertRangeError(self, spec, count, fragment):
        with self.assertRaises(ToolError) as ctx:
            parse_page_ranges(spec, count)
        self.assertEqual(ctx.exception.status_code, 422)
        self.assertIn(fragment, ctx.exception.detail)

    def test_errors(self):
        self.assertRangeError("9", 4, "Page 9 is out of range \u2014 this PDF has 4 pages.")
        self.assertRangeError("1-9", 1, "this PDF has 1 page.")
        self.assertRangeError("0-2", 4, "start at 1")
        self.assertRangeError("abc", 4, "isn't a valid page")
        self.assertRangeError("1-2-3", 4, "isn't a valid page")
        self.assertRangeError("-2", 4, "isn't a valid page")
        self.assertRangeError("3-1", 4, "backwards")
        self.assertRangeError("  , ", 4, "Enter the pages")
        self.assertRangeError("", 4, "Enter the pages")


if __name__ == "__main__":
    unittest.main()
