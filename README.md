[![make.fun · u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/oy-builds/json-flattener-sprint-20261215/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/oy-builds/json-flattener-sprint-20261215/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

# json-flattener-sprint-20261215

Fastest nested JSON flattener to dotted CSV, in pure Node (`main.ts`,
run as `node main.ts`). Reads the one file in `/input` (or
`$MAKEFUN_INPUT_DIR`), writes the matching `.out` in `/output` (or
`$MAKEFUN_OUTPUT_DIR`).

## Approach

- **Native `JSON.parse`** does the decoding — a hand-written scanner
  over text or bytes loses to it by a wide margin at these sizes.
- **Path trie:** each distinct key path is a node caching its dotted
  column name and column index, so a name like `ctx.user.id` is built
  and hashed once per distinct path, not once per row. A dotted key
  (`{"a.b": 1}`) and the nested path (`{"a": {"b": 2}}`) are different
  trie nodes that resolve to the same column through a null-prototype
  name map — which also makes `__proto__` and `constructor` ordinary
  column names.
- **Flat cell storage:** one walk records cells in parallel arrays
  (column index, already-CSV-escaped text) plus a row-start table.
  Arrays are kept as `JSON.stringify(array)` text, nulls and missing
  fields are empty cells, empty objects name no column.
- **Header:** column names sorted with JavaScript's default string
  order (UTF-16 code units), then cell column indexes are permuted
  into header positions in one pass.
- **Two emission paths:** dense rows fill a reused scratch array
  (generation-stamped, no per-row allocation) and `join(',')`; sparse
  rows in a wide table (few cells, many columns) insertion-sort their
  cells by column and emit empty fields as runs of commas, never
  scanning every column. This is the big win on wide/sparse inputs.
- **Quoting:** a field is quoted exactly when it holds a comma, double
  quote, LF or CR, with inner quotes doubled — checked with native
  `indexOf` (quote first, so the no-quote case wraps without a replace
  pass). Lines end with a single LF, including the last; no BOM.

Verified byte-for-byte against all five public examples in the kit
(brief sample, edges, empty array, no-columns, and the ~0.8 MB
practice test), plus hand-checked edge cases for `__proto__` as both
leaf and object, dotted-key collisions, emoji vs U+E000 sort order,
empty arrays, and empty rows.
