# L06 access

Implements field, quoted/interpolated field, index and slice suffixes, with
access-owned optional steps. Keys run before targets; slice starts are outermost,
then ends, then targets. Numeric array indices truncate toward zero. Slice starts
round down and ends round up, after negative-offset adjustment. Strings count
Unicode code points. Array keys search for overlapping structural subarrays.

Run the committed regression tests with:

```sh
node --test test/L06-access.test.js
```

Verification against the supplied jq 1.8.2 covered 10,986 matching query cases,
234 special-number helper cases, and 72 optional-scope cases. The scope harness
supplied a temporary generic L15 catch because that leaf remains a stub.
The differential runners and detailed results are in `/tmp/l06-*`, not committed.
Numeric inputs were coerced to doubles in the reference to follow DESIGN.md's
waves 1–3 model; jq's preserved numeric spelling belongs to Wave 4.

The task explicitly requires `.[a:b]` with both bounds omitted (`.[:]`), and a
Slice node with null ends. That syntax is implemented. The supplied binary
rejects `.[:]` (also `.[ : ]`) at compile time; this is the sole deliberate
syntax discrepancy with that binary. On `[0,1,2]`, this implementation returns
`[0,1,2]`, while jq reports a compile error.
