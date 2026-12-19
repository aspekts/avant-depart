# Clasp · Promise verification

A person opening a case should be able to answer three questions in five seconds.

1. Which appointment is still booked?
2. What prevents an earlier visit?
3. Who checks what next?

Test this with a new person in each role. Show the initial board for five seconds, hide it, and ask those questions without hints. Expect Saturday for Sushi Kumo, the Collectivia return blocking Tuesday, and Émilie checking the repair. Record each answer separately. A layout check alone cannot establish comprehension.

## Identity and entry points

- Use the clean Fraunces Italic wordmark for navigation. Keep the dithered mechanical clasp large enough to read on the landing page. Use the flat stepped mark at favicon scale.
- White is the working surface. Ink carries essential information. Green highlights primary actions and verified states. A label and an icon must still communicate the state without colour.
- The landing page explains the change a customer could accept. Open `/tableau` to begin the case. Session links should bypass the landing page. Returning home from the workspace must preserve a path back to that session.
- Keep the dispatcher with the decision it illustrates. Keep the full mechanical hero off the working screens so the dates and next action lead.

## Role and handoff

| View | First decision | Exit |
| --- | --- | --- |
| List | Which case should I inspect? | Open Sushi Kumo. The queue is an export. Lyon evidence stays read-only. |
| Board | Can we move this visit? | Compare the held and possible slots. Open the named person's task. |
| Field | Is the repair still holding? Is the specified part physically present? | Report the result or leave it unresolved. Return to planning. |
| Board | Can the technician arrive and gain access? Can the earlier visit be released? | Confirm each condition separately. Show the offer only after server approval. |
| Customer | Should Tuesday replace Saturday? | Explicit acceptance replaces Saturday. Inaction keeps Saturday. |

A fault or missing part before acceptance keeps Saturday. After acceptance, a lost condition requires human follow-up and keeps Tuesday. Do not infer a cancellation or a new availability from an illustration. These views represent roles in a shared simulation. They do not enforce separate user permissions.

## Reusable elements

- `src/styles/continuite-tokens.css` defines ink, paper, rules, focus, type, scale and responsive spacing. Use Switzer for actions and labels, Instrument Serif only for the case heading, JetBrains Mono for dates, times and references.
- `Slot` pairs a date and time with a name, explicit status and short explanation. Held, pending, blocked, offered and removed marks all have text equivalents. Keep the held booking visible alongside the proposed change.
- `DecisionPanel` presents the owner, decision and one primary action. Offer a secondary refusal or uncertainty option where needed. Use a specific verb and object. Keep source lines and test controls in disclosures.
- `Dispatcher` is decorative. Render one transparent pose, reserve its dimensions and keep it out of the accessible name. Keep the action understandable with images disabled. No loop or motion is required.
- `decisionFor` maps the latest session state to the board's next step. It does not grant permission or compute availability. New actions must go through the versioned server endpoint.
- Use the shared `ActionButton` for decisions. Keep primary buttons at least 56px high. Preserve visible focus and disabled states during writes. When a network reply is uncertain, refresh before enabling another write.

## Pose vocabulary

| Asset | Meaning |
| --- | --- |
| review | Investigate the previous visit |
| inventory | Inspect the actual part |
| route | Verify arrival |
| access | Verify entry |
| awaiting-release | Wait for a human decision |
| offered | Customer can review a proposal |
| confirmed | Server recorded customer acceptance |
| withdrawn | A condition failed before acceptance |
| incident | A condition changed after acceptance |

## Applying the pattern elsewhere

For a distributor, the request could be an earlier delivery. Compare the booked date with a candidate date, check physical stock, loading capacity and receiving access, then obtain dispatch approval and the recipient's acceptance. This is a design example only. No distribution integration exists.

## Release checks

Run `npm test` and `npm run build`. Exercise both languages, keyboard focus, small screens, reduced motion, missing evidence, withdrawal, stale data and post-confirmation incidents. Check the initial board at 390×844 and a 1440×900 capture at half size. Keep source notes in their original language.
