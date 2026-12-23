# Changelog

## 1.0.15

- Fixed: files larger than about 75 KB failed with "413 Payload Too Large". Files and HTML are now sent as `multipart/form-data`.
- Improved: errors show the API's own explanation (quota, plan limit, unsupported file) instead of a generic text.
- Improved: output items carry `pairedItem`, so later nodes can refer back to the input item.

Nothing changes for existing workflows: node name, operations, parameters, credential type and output (`output.pdf` in the chosen binary field) are the same.
