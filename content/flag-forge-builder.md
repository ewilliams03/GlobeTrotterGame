# Flag Forge builder

How the builder covers 192 of the 193 UN members (upgrade of 10 Dec 2026; before it, 63). The geometry, symbols, placement rules and the per-flag choices live in `src/games/flag-forge/shapes.ts`; the specs live in `flags.json`.

## The one rule that keeps it fun on a phone: a short tray per flag

51 layouts cannot all be on screen. For each flag show:

- **8 layouts**: the right one plus 7 decoys, picked deterministically from the day and country code, in a fixed library order (so the right one is not always first). Prefer decoys that look alike: at least 3 from the same group, always include `h3` and `v3`. One-off shapes should also appear as decoys now and then, otherwise seeing one gives the answer away.
- **6 symbols**: `none`, `emblem`, the right one (if different) and fill from the rest, same deterministic pick.
- **9 colours**: always all of them.

So the player makes the same three choices as today (shape, colours, symbol) and never scrolls a long list. Position of the symbol is never a choice: the layout decides it. The hint still locks the layout.

## Coordinates

Everything is drawn in a 4:3 viewBox, `0 0 400 300`, matching flag-icons.

## Colours

The original 8, plus `maroon` `#8a1538`, label "Maroon" (Qatar, Latvia, Sri Lanka).

## Layouts

### Existing layouts (step A)

| id | Label | Colour slots, in order | Symbol anchor x, y, scale | New flags | Which |
|---|---|---|---|---|---|
| `plain` | Plain | 1: Field | 200, 150, 1 | 9 | Albania, Cyprus, Kazakhstan, Micronesia, North Macedonia, South Korea, Saudi Arabia, Switzerland, Tunisia |
| `h2` | 2 horizontal | 2: Top, Bottom | 200, 150, 1 | 4 | Angola, Haiti, Liechtenstein, Singapore |
| `h3` | 3 horizontal | 3: Top, Middle, Bottom | 200, 150, 1 | 14 | Honduras, India, Iran, Iraq, Lesotho, Malawi, Nicaragua, Rwanda, Serbia, Slovakia, Slovenia, Syria, Tajikistan, Venezuela |
| `v2` | 2 vertical | 2: Left, Right | 200, 150, 1 | 2 | Malta, Portugal |
| `v3` | 3 vertical | 3: Left, Middle, Right | 200, 150, 1 | 2 | Barbados, Mongolia |
| `nordic` | Nordic cross | 2: Field, Cross | 200, 150, 1 | 0 |  |

### Reusable new layouts (step B)

| id | Label | Colour slots, in order | Symbol anchor x, y, scale | New flags | Which |
|---|---|---|---|---|---|
| `h121` | Wide middle | 3: Top, Middle, Bottom | 200, 150, 1 | 5 | Belize, Cambodia, Lebanon, Mauritania, Spain |
| `v121` | Wide centre | 3: Left, Centre, Right | 200, 150, 1 | 2 | Canada, Saint Vincent and the Grenadines |
| `bands5` | Edged middle | 4: Top, Thin lines, Middle, Bottom | 200, 150, 1 | 11 | Botswana, Cape Verde, Costa Rica, North Korea, Eswatini, The Gambia, Israel, Kenya, Suriname, Thailand, Uzbekistan |
| `stripe` | One thin stripe | 2: Field, Stripe | 100, 232, 0.6 | 2 | Latvia, Nauru |
| `sideBar` | Narrow side bar | 2: Side bar, Field | 250, 150, 1 | 2 | Pakistan, Turkmenistan |
| `barH2` | Side bar + 2 | 3: Side bar, Top, Bottom | 67, 150, 0.7 | 4 | Belarus, Benin, Guinea-Bissau, Madagascar |
| `barH3` | Side bar + 3 | 4: Side bar, Top, Middle, Bottom | 55, 55, 0.6 | 2 | Oman, United Arab Emirates |
| `canton` | Corner box | 2: Field, Box | 100, 75, 0.7 | 3 | China, Samoa, Tonga |
| `cantonStripes` | Stripes + box | 3: Stripe 1, Stripe 2, Box | 90, 83, 0.75 | 6 | Greece, Liberia, Malaysia, Togo, United States, Uruguay |
| `unionCanton` | Union Jack corner | 1: Field | 295, 150, 1 | 4 | Australia, Fiji, New Zealand, Tuvalu |
| `quarters` | Four quarters | 4: Top left, Top right, Bottom left, Bottom right | 100, 75, 0.8 | 2 | Chile, Panama |
| `frame` | Border | 2: Border, Centre | 200, 150, 1 | 2 | Maldives, Montenegro |
| `cross` | Centre cross | 3: Top left + bottom right, Top right + bottom left, Cross | 200, 150, 1 | 2 | Dominican Republic, Georgia |
| `nordic2` | Outlined Nordic cross | 3: Field, Outline, Cross | 200, 150, 1 | 2 | Iceland, Norway |
| `saltire` | Diagonal cross | 3: Top + bottom, Sides, Cross | 200, 150, 1 | 2 | Burundi, Jamaica |
| `tri2` | Triangle + 2 | 3: Triangle, Top, Bottom | 68, 150, 0.7 | 3 | Czechia, Djibouti, Philippines |
| `tri3` | Triangle + 3 | 4: Triangle, Top, Middle, Bottom | 65, 150, 0.65 | 8 | Bahamas, Equatorial Guinea, Jordan, Kuwait, Mozambique, São Tomé and Príncipe, South Sudan, Sudan |
| `arrow` | Double triangle | 3: Field, Outer triangle, Inner triangle | 60, 150, 0.65 | 2 | Guyana, Timor-Leste |
| `serrated` | Zigzag edge | 2: Left, Right | 200, 150, 1 | 2 | Bahrain, Qatar |
| `diagUp` | Rising band | 4: Top left, Band edges, Band, Bottom right | 75, 70, 0.7 | 6 | Congo, DR Congo, Namibia, Saint Kitts and Nevis, Solomon Islands, Tanzania |
| `diagDown` | Falling band | 4: Bottom left, Band edges, Band, Top right | 320, 70, 0.7 | 1 | Trinidad and Tobago |
| `splitUp` | Split rising | 2: Top left, Bottom right | 200, 150, 1 | 1 | Bhutan |
| `splitDown` | Split falling | 2: Top right, Bottom left | 200, 150, 1 | 2 | Bosnia and Herzegovina, Papua New Guinea |

### One-off shapes (step C)

| id | Label | Colour slots, in order | Symbol anchor x, y, scale | New flags | Which |
|---|---|---|---|---|---|
| `union` | Union Jack | 3: Field, White parts, Crosses | 200, 150, 1 | 1 | United Kingdom |
| `diamond` | Diamond | 2: Field, Diamond | 200, 150, 1 | 1 | Brazil |
| `h4` | 4 horizontal | 4: 1st, 2nd, 3rd, 4th | 200, 150, 1 | 1 | Mauritius |
| `h4bar` | 4 stripes + post | 5: 1st, 2nd, 3rd, 4th, Upright bar | 55, 40, 0.5 | 1 | Central African Republic |
| `h6` | 6 repeating | 3: 1st + 4th, 2nd + 5th, 3rd + 6th | 200, 150, 1 | 1 | Uganda |
| `tri4` | Triangle + 4 | 5: Triangle, 1st, 2nd, 3rd, 4th | 68, 150, 0.65 | 1 | Comoros |
| `tri5` | Triangle + 5 | 3: Triangle, Stripe 1, Stripe 2 | 75, 150, 0.7 | 1 | Cuba |
| `tri7` | Triangle + 7 | 5: Triangle, Outer stripes, Next, Next, Centre | 65, 150, 0.65 | 1 | Zimbabwe |
| `longtri` | Long triangle | 3: Triangle, Top, Bottom | 105, 150, 0.9 | 1 | Eritrea |
| `triplecross` | Triple cross | 4: Field, 1st line, 2nd line, 3rd line | 200, 150, 1 | 1 | Dominica |
| `lowbars` | Corner stripes | 4: Field, 1st bar, 2nd bar, 3rd bar | 320, 55, 0.7 | 1 | Zambia |
| `twobands` | Two falling bands | 3: Field, Upper band, Lower band | 200, 150, 1 | 1 | Brunei |
| `rays` | Two rising rays | 3: Field, Upper ray, Lower ray | 100, 90, 0.9 | 1 | Marshall Islands |
| `fan` | Fan | 5: 1st, 2nd, 3rd, 4th, 5th | 200, 150, 1 | 1 | Seychelles |
| `pall` | Sideways Y | 5: Top, Bottom, Y shape, Y outline, Triangle | 200, 150, 1 | 1 | South Africa |
| `yfork` | Black-edged Y | 4: Top, Bottom, Wedge, Y line | 60, 150, 0.6 | 1 | Vanuatu |
| `vee` | Big V | 4: Sides, V top, V middle, V bottom | 200, 95, 1 | 1 | Antigua and Barbuda |
| `peak` | Centre peak | 4: Field, Outline, Tall triangle, Low triangle | 200, 150, 1 | 1 | Saint Lucia |
| `framedSaltire` | Bordered diagonal cross | 3: Border, Top + bottom, Sides | 200, 150, 1 | 1 | Grenada |
| `waves` | Waves | 3: Sky, Wave lines, Sea | 200, 90, 1 | 1 | Kiribati |
| `pennants` | Two pennants | 2: Flag, Border | 165, 215, 0.55 | 1 | Nepal |
| `panels` | Framed panels | 4: Border, 1st stripe, 2nd stripe, Panel | 270, 150, 1 | 1 | Sri Lanka |

## Symbols

Existing: `none`, `star`, `crescent`, `sun`, `disc`, `emblem` (unchanged; `emblem` stays the fixed gold shield with no colour choice). New, all with one colour:

| id | Label | New flags | Which |
|---|---|---|---|
| `stars` | Several stars | 17 | Australia, Bosnia and Herzegovina, Burundi, Cape Verde, China, Honduras, Micronesia, New Zealand, Panama, Saint Kitts and Nevis, Samoa, São Tomé and Príncipe, Solomon Islands, Syria, Tuvalu, United States, Venezuela |
| `cross` | Cross | 4 | Georgia, Greece, Switzerland, Tonga |
| `bird` | Bird | 5 | Albania, Kiribati, Papua New Guinea, Uganda, Zambia |
| `tree` | Tree or leaf | 2 | Canada, Lebanon |
| `writing` | Writing | 2 | Iraq, Saudi Arabia |
| `wheel` | Wheel | 1 | India |

Coloured symbols (need `symbolColor`): `star`, `stars`, `crescent`, `sun`, `disc`, `cross`, `bird`, `tree`, `writing`, `wheel`.

## Placement rules

All depend only on what the player has picked, so they leak nothing. None of them changes any of the 63 existing flags (checked).

1. Default: the layout's anchor.
2. `h2`, symbol colour matches one half: the symbol moves to the left of the other half (Singapore).
3. `h3`, symbol colour matches the middle stripe: symbol moves to the top stripe (Malawi, Rwanda). `stars` on `h3` draws a bit smaller.
4. `bands5`, white symbol on a white middle: top left (Uzbekistan).
5. A disc is drawn behind the symbol when: `plain` and symbol colour equals the field (white disc, Tunisia); `bands5` and symbol colour equals the middle (white disc, North Korea); `saltire` (disc in the cross colour, Burundi); `framedSaltire` (disc in the border colour, Grenada); `h6` (white disc, Uganda).
6. `quarters` + `stars`: one star top left in the symbol colour, one bottom right in the top-right quarter's colour (Panama).
7. `cross` + `cross`: four small crosses, one in each quarter (Georgia).

## What "honest enough" means

A flag is in if the player can get its **layout, main colours and main symbol** right. These are allowed to be simplified, because the real flag is shown right after forging:

- thin outlines and fine edging;
- stripe widths that are a bit different;
- the number and arrangement of stars;
- where the symbol sits;
- detailed artwork (crests, animals, buildings, maps) drawn as the generic **emblem** shield.

What is simplified, per country (an idea for later: show this as one line under the real flag):

| Country | What is simplified |
|---|---|
| Albania | two-headed eagle drawn as the bird |
| Angola | gear, machete and star drawn as the emblem |
| Bahamas | aquamarine counts as light blue |
| Barbados | trident drawn as the emblem |
| Belarus | ornament on the side bar left out |
| Belize | red edges are thinner in real life |
| Bhutan | dragon drawn as the emblem |
| Bosnia and Herzegovina | real flag has a blue strip at the fly and a line of stars |
| Brazil | motto and stars on the globe left out |
| Cape Verde | stripe sits lower in real life |
| Cambodia | temple drawn as the emblem |
| Canada | maple leaf drawn as the tree or leaf |
| Chile | blue square is narrower in real life |
| Costa Rica | civil flag, no coat of arms |
| Cyprus | island map and olive branches drawn as the emblem |
| North Korea | white disc behind the star left out |
| Dominica | parrot and ring of stars drawn as the emblem |
| Equatorial Guinea | emblem sits in the middle in real life |
| Eritrea | olive wreath drawn as the emblem |
| Eswatini | shield and spears drawn as the emblem |
| Grenada | small stars and nutmeg left out |
| Guyana | thin white and black outlines left out |
| Honduras | turquoise counts as light blue |
| Iran | lettering along the stripes left out |
| Israel | six-point star counts as the star |
| Kazakhstan | eagle and side ornament left out |
| Kenya | shield and spears drawn as the emblem |
| Kiribati | sun behind the bird left out |
| Kuwait | shape is a trapezoid in real life |
| Lesotho | hat drawn as the emblem |
| Liechtenstein | crown drawn as the emblem |
| Maldives | real crescent has no star |
| Malta | George Cross drawn as the emblem |
| Marshall Islands | 24-point star counts as the sun |
| Mozambique | thin white lines left out |
| Nepal | moon left out |
| Portugal | green part is narrower in real life |
| South Korea | taegeuk and trigrams drawn as the emblem |
| Rwanda | top stripe is deeper in real life |
| Saint Vincent and the Grenadines | three diamonds drawn as the emblem |
| Saudi Arabia | sword left out |
| South Africa | thin yellow line left out |
| South Sudan | thin white lines left out |
| Sri Lanka | lion drawn as the emblem |
| Tajikistan | crown and stars drawn as the emblem |
| Turkmenistan | carpet patterns and stars left out |
| Uganda | crane on a white disc drawn as the bird |
| Uzbekistan | crescent sits top left in real life |
| Vanuatu | boar's tusk drawn as the emblem |
| Zimbabwe | bird and star drawn as the emblem |

Two more not listed above: Tunisia's white disc is added automatically, and Georgia's small crosses are plain rather than flared.

## Exceptions

**Afghanistan (the only one of 193 left out).** It is not a drawing problem. Two different flags are in use for the country (the one in flag-icons and the one its current authorities fly), so whichever we call "correct" is a political statement. House rule says no political framings. If the owner wants it anyway, the flag-icons version is `v3` black, red, green + `emblem`.

No other country is impossible. The one-off shapes that are the roughest likenesses: Nepal, Dominica, Brunei, Sri Lanka, Kiribati. They are recognisable but I would schedule them as hard.

## Scheduling rules

- A flag returns after at least 45 days (validator).
- Never two flags with the same layout on one day; at most one `emblem` flag (validator) and one one-off shape a day.
- Difficulty follows the weekly rhythm in `question-master-notes.md`: easy = famous flags and classic shapes; hard = one-off shapes, fussy 4 or 5 colour flags, little-known flags.
- Israel has a spec but is not scheduled: it is missing from `src/data/countries.ts`, whose map points are capital cities, and choosing one there is a political call for the owner.
- Append only: today and past days in `flags.json` stay as they are.
