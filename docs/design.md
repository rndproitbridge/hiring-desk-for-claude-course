# HireDesk design

Who it is for: HR at small Indian companies (a retail chain, a software firm), their hiring managers, and the people applying. The job of the interface is to get HR through a queue of decisions, and to show plainly what the AI did and what is waiting for a person.

## The one idea

**The gate.** AI work moves on a teal track. It stops at a marigold gate, and only a person opens it. The gate appears in the same form everywhere it matters: the landing page demo, the pipeline board, the "Waiting for you" list on Today, and the stage bar on a candidate's page. Everything else stays quiet so the gate is what you remember.

## Colour

| Name | Hex | Job |
| --- | --- | --- |
| Paper | `#edf1ef` | App background, sidebar |
| Canvas | `#ffffff` | Where the work sits |
| Ink | `#12282e` | Text, primary buttons |
| Muted | `#5b6d73` | Secondary text |
| Line | `#d6dfdc` | Hairlines |
| Teal (AI) | `#0e6670` | Anything the AI did or is doing |
| Marigold (person) | `#a8480b` | Anything waiting for, or decided by, a person |
| Marker | `#fff0a3` | Evidence quoted from a CV |

Teal and marigold are never decoration. If something is teal, the AI did it.

## Type

- Hanken Grotesk for everything on screen. Headings 600, tracking -0.02em. The landing headline is 700, very tight, large.
- Newsreader italic only for words a candidate wrote (evidence quotes) and for the offer letter. It reads like the document it is.
- Scale: 12, 13, 14, 16, 20, 24, 32, 48, 72.

## Layout

Staff app: a sidebar on paper, and the page on a white canvas with one large rounded corner. Inside the canvas, use sections and hairlines, not a card around everything. Cards are for things you can pick up: a candidate on the board, a decision at a gate, an agent run.

```
+-----------+--------------------------------------------+
| HireDesk  | Title                            [Action]  |
| FreshMart |--------------------------------------------|
|           |                                            |
| Today   3 |  sections separated by hairlines           |
| Pipeline  |                                            |
| Jobs      |                                            |
| ...       |                                            |
| Teaching  |                                            |
| Asha, HR  |                                            |
+-----------+--------------------------------------------+
```

Radii follow hierarchy: canvas 16px, panels 10px, controls 8px, chips 6px, avatars round.

Text is left-aligned everywhere. Numbers use tabular figures.

## Rules

- No all-caps labels, no dots between meta items, no arrows on buttons.
- Buttons say what happens: "Invite to interview", not "Submit".
- Empty states say what to do next.
- One moment of motion, on the landing page. Elsewhere motion only answers an action (a new agent step arriving, a card moving).
- Visible focus, works on a phone, respects reduced motion.

## What I changed after reviewing the first plan

- A dark ink sidebar was the first idea. That is the default look of most dashboards, so the sidebar sits on the paper colour instead and the canvas carries the content.
- A gradient hero with a headline and product screenshot was the first idea for the landing page. It is replaced by the gate demo, which only makes sense for this product.
