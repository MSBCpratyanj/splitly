# Splitly design notes

## Brief
- **Subject:** splitting everyday bills between friends, housemates, couples and trip groups (default currency INR).
- **Audience:** ordinary people, often on a phone, often mid-dinner or mid-trip. Not accountants.
- **Primary job:** answer "who owes whom, and how much?" at a glance, then make adding an expense fast.

## Tokens

### Colour
| Name | Hex | Role |
|---|---|---|
| Ink | `#1E2B2F` | text, primary buttons, top bar |
| Paper | `#F3F5F2` | app background (cool, faintly green: not cream) |
| Sheet | `#FFFFFF` | lists, dialogs |
| Marigold | `#F4B421` | brand mark, focus ring, the one bright note |
| Jade | `#16775A` | money coming to you |
| Raspberry | `#B8264F` | money you owe |
| Line | `#DDE3DE` | rules and borders |
| Muted | `#5C6B66` | secondary text (4.9:1 on Paper) |

Jade vs raspberry is never the only signal: every amount also says "you owe", "owes you", "gets back".

### Type
- **Bricolage Grotesque** (variable, self-hosted): headings, the brand, and every money figure, with tabular numbers so columns of amounts line up.
- **Atkinson Hyperlegible Next** (self-hosted): body and form text. Designed for legibility, which suits a screen full of amounts and names.
- Scale (1.2 minor third): 13 / 15 / 18 / 22 / 26 / 38px. Headings in sentence case. No all-caps labels.

### Layout
```
+------------------------------------------------------------+
| [S] Splitly                                  Asha  Log out |  ink bar
+--------------+---------------------------------------------+
| Dashboard    |  Dashboard                                  |
| Activity     |  [ jade ========|==== raspberry ]  tally    |
|              |   owed to you ₹850      you owe ₹0          |
| Groups   +   |                                             |
| (G) Goa trip |  People who owe you        People you owe   |
| (F) Flatmate |  (B) Bilal     ₹183         nobody          |
|              |                                             |
| Friends  +   |  Recent activity                            |
| (B) Bilal    |  ...                                        |
+--------------+---------------------------------------------+
```
- Left aligned throughout; money right-aligned in its own column.
- Lists sit on white "sheets" on the paper background, but sections aren't chopped into identical cards.
- Expense rows read like ledger lines: date block, category, description, amount column.

### Icons
- **Lucide** (`lucide-react`) only, 1.75 stroke, in ink-2. No emoji anywhere in the UI (`src/icons.tsx` maps categories, group types and activity events to icons).

## Principles
1. **The memorable thing is the tally bar:** a two-sided bar, jade (owed to you) and raspberry (you owe), meeting at a fulcrum. It's the one moment of motion (it grows in once on load; off when reduced motion is set).
2. **Everything else stays quiet:** ink, paper and one bright marigold. No gradients, no shadows except on dialogs.
3. **People are faces:** initials avatars in a few muted tints make names easy to scan.
4. **Plain words:** "Chen pays you ₹666.67" instead of "Chen → you"; sentence case; buttons say what happens.

## Review against generic defaults (from the frontend-design skill)
- The hero was heading towards the default "big number + small label". **Changed:** the tally bar shows both sides and the balance between them, which only makes sense for a bill splitter.
- The old styles had **all-caps tracked headings** and **meta strings joined with middle dots** everywhere. Both are listed tells. **Changed:** sentence-case headings; meta split into separate spans or plain commas.
- The old indigo + system font + white card on grey was the SaaS-card kit. **Changed:** ink/paper/marigold palette, two chosen typefaces, rows instead of cards.
- I considered a cream + serif "ledger" look and rejected it: it's cluster #1 in the skill's list.
