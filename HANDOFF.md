# Studio handoff · 2026-12-15

The owner approved an independent gramlot-studio repository with Gramlot
as its dependency and requested transfer of the work (“ok fallo e tramite
handoff porta questo lavoro lu”). Work on Studio here on develop. The prior
tools/gramlot-studio source was uncommitted. Keep the prior recovery copy
untouched. No application deployment or core release is part of this move.

## Current scope

- Theme Designer uses Ant palettes, semantic CSS roles, Light/Dark comparison,
  Geometry, Typography, Icons, States and Preview. Save retains the editable
  TYTX recipe in SQLite. Export produces CSS. Keep icon mappings, per-widget
  exceptions and variant selections on reopen. Do not reintroduce Material.
- The last verified standalone deployment at transfer was 20261214T195223Z.
  Geometry supports Flat, Bevel, Convex and Concave with intensity, gloss
  and lighting. Icon menus show a single active-mode color and preview on
  actual icons. The five example themes exercise application style and reset.
- Component Designer inspects components, examples, methods, parameters
  and imports. SQLite capture and restore are experiments. JavaScript
  remains authoritative. Page Designer is planned.
- Core integration is still local. The ignored core checkout contains the
  Ant work based on 11ab1db1. Do not replace it with an older release.
  See GC-070, GC-510 and GC-515 in core/docs. Keep core independent of Studio.
- Pending owner decision: remove the gray frame from secondary tabs such
  as Shape, Limits and Application, retaining bold active text, underline
  and a thin divider. The proposal has not been approved.

## Verification at transfer

The owner selected “GitHub gramlot-org/gramlot-studio pubblico”. The
public repository uses develop. The local core changes are separate and
unpublished. A fresh clone requires a compatible built core checkout.

Both builds, ten unit tests, check-theme.mjs and check-style.mjs passed.
The standalone build matched the earlier output after accounting for
module paths. The Component Designer check-page.mjs test stopped at
“Missing live preview: gramlot-bar-code” in both the previous workspace
and this repository. Remaining components in that check are unverified.
