# animus-subject-openalex-fields

OpenAlex fields subject backend plugin for Animus.

This plugin uses the public OpenAlex Fields API to expose second-level research taxonomy categories, their parent domains, and related subfields as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-openalex-fields
```

Optional environment:

- `OPENALEX_FIELD_SEARCH`: field search query, default `Medicine`
- `OPENALEX_API_URL`: API base URL, default `https://api.openalex.org`
- `OPENALEX_FIELD_FILTER`: optional OpenAlex fields filter expression
- `OPENALEX_FIELD_SORT`: optional OpenAlex fields sort expression
- `OPENALEX_FIELD_LOCAL_QUERY`: local post-fetch text filter
- `OPENALEX_FIELD_LIMIT`: max fields from 1 to 100, default `25`
- `OPENALEX_MAILTO`: optional contact email sent to the OpenAlex polite pool

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
