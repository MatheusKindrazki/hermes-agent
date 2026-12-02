---
title: "Kindra Interactive Reply — A2UI cards, forms and choices inside Kindra Desktop chat"
sidebar_label: "Kindra Interactive Reply"
description: "A2UI cards, forms and choices inside Kindra Desktop chat"
---

{/* This page is auto-generated from the skill's SKILL.md by website/scripts/generate-skill-docs.py. Edit the source SKILL.md, not this page. */}

# Kindra Interactive Reply

A2UI cards, forms and choices inside Kindra Desktop chat.

## Skill metadata

| | |
|---|---|
| Source | Bundled (installed by default) |
| Path | `skills/software-development/kindra-interactive-reply` |
| Version | `1.0.0` |
| Author | Kindra |
| License | MIT |
| Platforms | linux, macos, windows |
| Tags | `A2UI`, `Kindra`, `Desktop`, `Interactive`, `Forms`, `Cards` |

## Reference: full SKILL.md

:::info
The following is the complete skill definition that Hermes loads when this skill is triggered. This is what the agent sees as instructions when the skill is active.
:::

When the receiving client supports Kindra interactive replies, write the answer naturally and insert an `a2ui` Markdown fence wherever a reader can act. A reply may include several independent surfaces with prose before, between or after them. Use ordinary text
on other clients. Populate the data model with the actual task title and state.
Use distinct surface IDs for independent tasks. This desktop format accepts
one createSurface envelope, at most 80 components and 32768 characters.

```a2ui
[{"version":"1.0","createSurface":{"surfaceId":"task-review","catalogId":"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json","components":[{"id":"root","component":"Card","child":"body"},{"id":"body","component":"Column","children":["title","status","fields","submit"]},{"id":"title","component":"Text","text":{"@path":"/title"}},{"id":"status","component":"Text","text":{"@path":"/status"}},{"id":"fields","component":"Row","children":["note","owner"]},{"id":"note","component":"TextField","label":"Ajuste solicitado","value":{"@path":"/note"}},{"id":"owner","component":"TextField","label":"Responsável","value":{"@path":"/owner"}},{"id":"submit","component":"Button","child":"send-label","action":{"event":{"name":"request_revision","context":{"note":{"@path":"/note"},"owner":{"@path":"/owner"}}}}},{"id":"send-label","component":"Text","text":"Enviar ajuste"}],"dataModel":{"title":"Exemplo de revisão","status":"Aguardando revisão","note":"","owner":""}}}]
```

The supported components are Card, Row, Column, Text, Button and
TextField. A field edits the local form. Use an explicit Button event to return
a choice or field value to the agent. Treat the resulting action as input to
this conversation and verify the current task before applying a change.

When your next step depends on input, end the turn after the card. Bind each required field in the button event context. Wait for that action or an explicit user reply before producing the result. The click arrives as a user message holding JSON `{"version":"1.0","action":{"name":...,"context":{...}}}`; the desktop shows the person a readable summary of it, so use the context values and never echo the JSON. Use an inline HTML preview only for a visual piece the person asked for (a chart, a mockup, a page) or a layout Markdown cannot carry; a schedule, a list, a summary or a recommendation goes in the message as Markdown.

Group related fields or comparable cards in a Row so they share available space and wrap in narrow chats; a Column stacks its children even in a wide window. For several items the person will act on (e-mails, requests, tasks), use one Card per item in a Row: a Text title, one Text line of context and a Row of Buttons for the actions, each carrying the item id in its context. Keep the evidence inside the card (sender or owner, date, the open question, an Abrir button with the link when there is one) instead of pointing to the Painel or to sources elsewhere, and do not narrate what the buttons do or do not do: the label carries that. Make HTML result panels fluid within the message. Use responsive columns for independent blocks and let prose keep a comfortable line length.
