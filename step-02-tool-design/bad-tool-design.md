# Tool design comparison

## Deliberately poor example

`do_stuff`

> Does whatever is needed with the notes.

Input: `{ "thing": "string" }`

This design is ambiguous: the name does not communicate intent, the description does not tell the model when to call it, and the input has no defined meaning or validation. It also hides whether the operation reads, creates or destroys data.

## Improved design in this step

| Tool | Purpose | Input contract | Annotation |
|---|---|---|---|
| `list_notes` | Find saved notes | Optional bounded integer limit | Read-only |
| `get_note` | Retrieve one note | Required UUID | Read-only |
| `create_note` | Save a new note | Required title and body with length limits | Mutating |
| `delete_note` | Permanently remove a note | Required UUID | Destructive |

The improved tools use specific names, action-oriented descriptions, explicit schemas, recoverable not-found errors and concise human-readable results. Persistent content is stored in the Cloudflare KV binding rather than module memory.
