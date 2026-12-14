# Postel's Law

Be liberal in what you accept and conservative in what you send. Accept the many ways people type, paste and format input; give back output that is clear and consistent.

## Apply

- Accept every reasonable format of a value: phone numbers with spaces, dashes or a country code; dates in the local order; amounts with or without currency symbol and thousands separators; codes in either case.
- Trim leading and trailing whitespace; normalise case where case carries no meaning (emails, codes).
- Parse pasted input generously: a pasted one-time code fills all its boxes, a pasted list fills a list.
- Use the right `type`, `inputmode` and `autocomplete` attributes so devices and browsers can help.
- Validate on blur or submit, not on each keystroke, and say what format works rather than only that the input is wrong.
- Show output in one consistent format (one date format, one number format) across the product.

## Look for

- A field that rejects input a person would reasonably type: `pattern` attributes or regexes that forbid spaces, dashes, `+`, lower case or a trailing space.
- Errors shown while the person is still typing the first characters.
- An error that says "Invalid" without the expected format.
- Missing `autocomplete`, `inputmode` or `type` on email, phone, name, address, one-time-code and payment fields.
- Split inputs (code boxes, phone parts) that break on paste.
- The same kind of value shown in different formats on different screens.
- Search that fails on a different case, a plural, a typo or extra whitespace, where the data is small enough to match loosely.

## Severity

- **High**: valid input is rejected and the person cannot tell how to make it pass, so the task stops.
- **Medium**: input is rejected until reformatted by hand; paste breaks; error messages lack the format.
- **Low**: missing autocomplete hints; inconsistent output formats.

## Fix

- Normalise before validating: strip spaces, dashes and symbols, lower-case, then check.
- Move validation to blur or submit; name the format in the message ("Use a date like 2026-03-31").
- Add the right `autocomplete`, `inputmode` and `type`.
- Handle `paste` on split inputs by spreading the value.
- Pick one display format per kind of value and use it everywhere.

## Not a violation

- Strict input where ambiguity would cause harm, for example an amount in a payment where a misplaced separator changes the value by 1000. Be strict, and say so in the label.

## Further reading

- [Postel's Law on Laws of UX](https://lawsofux.com/postels-law/): the law, its origin, and the research behind it.
- [Understanding WCAG 2.2: Identify Input Purpose](https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html)
