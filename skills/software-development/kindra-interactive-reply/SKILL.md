---
name: kindra-interactive-reply
description: Present a task, editable field or decision inside a Kindra Desktop conversation using Google A2UI 1.0.
---

When the receiving client supports Kindra interactive replies, write the answer naturally and insert an `a2ui` Markdown fence wherever a reader can act. A reply may include several independent surfaces with prose before, between or after them. Use ordinary text
on other clients. Populate the data model with the actual task title and state.
Use distinct surface IDs for independent tasks. This desktop format accepts
one createSurface envelope, at most 80 components and 32768 characters.

```a2ui
[{"version":"1.0","createSurface":{"surfaceId":"task-review","catalogId":"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json","components":[{"id":"root","component":"Card","child":"body"},{"id":"body","component":"Column","children":["title","status","note","submit"]},{"id":"title","component":"Text","text":{"@path":"/title"}},{"id":"status","component":"Text","text":{"@path":"/status"}},{"id":"note","component":"TextField","label":"Ajuste solicitado","value":{"@path":"/note"}},{"id":"submit","component":"Button","child":"send-label","action":{"event":{"name":"request_revision","context":{"note":{"@path":"/note"}}}}},{"id":"send-label","component":"Text","text":"Enviar ajuste"}],"dataModel":{"title":"Exemplo de revisão","status":"Aguardando revisão","note":""}}}]
```

The supported components are Card, Row, Column, Text, Button and
TextField. A field edits the local form. Use an explicit Button event to return
a choice or field value to the agent. Treat the resulting action as input to
this conversation and verify the current task before applying a change.

When your next step depends on input, end the turn after the card. Bind each required field in the button event context. Wait for that action or an explicit user reply before producing the result. Use HTML previews for the visual result.

Group related fields or comparable cards in a Row so they share available space and wrap in narrow chats. Make HTML result panels fluid within the message. Use responsive columns for independent blocks and let prose keep a comfortable line length.
