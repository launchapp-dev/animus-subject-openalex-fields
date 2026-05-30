import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-openalex-fields";
const VERSION = "0.1.0";
const SUBJECT_KIND = "openalex.field";
const DEFAULT_API_URL = "https://api.openalex.org";
const DEFAULT_SEARCH = "Medicine";

interface Config {
  apiUrl: string;
  search: string;
  filter?: string;
  sort?: string;
  mailto?: string;
  localQuery?: string;
  limit: number;
}

interface OpenAlexFieldNode {
  id?: string;
  display_name?: string;
}

interface OpenAlexField {
  id?: string;
  display_name?: string;
  description?: string;
  display_name_alternatives?: string[];
  domain?: OpenAlexFieldNode;
  subfields?: OpenAlexFieldNode[];
  siblings?: OpenAlexFieldNode[];
  ids?: Record<string, string | undefined>;
  works_api_url?: string;
  works_count?: number;
  cited_by_count?: number;
  updated_date?: string;
  created_date?: string;
}

interface OpenAlexListResponse {
  meta?: { count?: number; per_page?: number; page?: number; next_cursor?: string };
  results?: OpenAlexField[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("OPENALEX_API_URL"), DEFAULT_API_URL),
    search: optionalEnv("OPENALEX_FIELD_SEARCH") ?? optionalEnv("OPENALEX_SEARCH") ?? DEFAULT_SEARCH,
    filter: optionalEnv("OPENALEX_FIELD_FILTER") ?? optionalEnv("OPENALEX_FILTER"),
    sort: optionalEnv("OPENALEX_FIELD_SORT") ?? optionalEnv("OPENALEX_SORT"),
    mailto: optionalEnv("OPENALEX_MAILTO"),
    localQuery: optionalEnv("OPENALEX_FIELD_LOCAL_QUERY") ?? optionalEnv("OPENALEX_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("OPENALEX_FIELD_LIMIT") ?? optionalEnv("OPENALEX_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function fieldId(field: OpenAlexField): string {
  return field.id ?? "";
}

function shortFieldId(id: string): string {
  return id.replace(/^https?:\/\/openalex\.org\/fields\//, "");
}

function fieldSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parseFieldSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!value) throw new Error(`expected id '${SUBJECT_KIND}:<openalex-field-id>', got '${id}'`);
  return value;
}

function toIso(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value) ? `${value}Z` : value;
  const millis = Date.parse(normalized);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function titleFromField(field: OpenAlexField): string {
  return field.display_name || shortFieldId(fieldId(field));
}

function nativeStatus(field: OpenAlexField): string {
  return field.domain?.display_name ? normalizeLabelValue(field.domain.display_name) : "field";
}

function statusFromField(field: OpenAlexField): SubjectStatus {
  return fieldId(field) && titleFromField(field) ? "done" : "ready";
}

function priorityFromField(field: OpenAlexField): number {
  const cited = field.cited_by_count ?? 0;
  if (cited >= 500000) return 1;
  if (cited >= 100000) return 2;
  if ((field.works_count ?? 0) > 0) return 3;
  return 4;
}

function labelsFromField(config: Config, field: OpenAlexField): string[] {
  const labels = new Set<string>(["openalex", "field", nativeStatus(field)]);
  if (config.search) labels.add(`search:${normalizeLabelValue(config.search)}`);
  if (field.domain?.display_name) labels.add(`domain:${normalizeLabelValue(field.domain.display_name)}`);
  for (const subfield of field.subfields?.slice(0, 4) ?? []) {
    if (subfield.display_name) labels.add(`subfield:${normalizeLabelValue(subfield.display_name)}`);
  }
  return [...labels];
}

function descriptionFromField(field: OpenAlexField): string {
  const hierarchy = field.domain?.display_name;
  const stats = [`works:${field.works_count ?? 0}`, `citations:${field.cited_by_count ?? 0}`];
  return [hierarchy, field.description, ...stats].filter(Boolean).join(" | ");
}

function subjectFromField(config: Config, field: OpenAlexField, fetchedAt = new Date().toISOString()): Subject {
  const id = fieldId(field);
  return {
    id: fieldSubjectId(id),
    kind: SUBJECT_KIND,
    title: titleFromField(field),
    description: descriptionFromField(field),
    status: statusFromField(field),
    created_at: toIso(field.created_date) ?? fetchedAt,
    updated_at: toIso(field.updated_date) ?? fetchedAt,
    labels: labelsFromField(config, field),
    assignee: field.domain?.display_name,
    url: id || undefined,
    native_status: nativeStatus(field),
    priority: priorityFromField(field),
    custom: {
      openalex_id: id,
      short_id: shortFieldId(id),
      description: field.description,
      display_name_alternatives: field.display_name_alternatives,
      domain: field.domain,
      subfields: field.subfields,
      siblings: field.siblings,
      ids: field.ids,
      works_api_url: field.works_api_url,
      works_count: field.works_count,
      cited_by_count: field.cited_by_count,
      raw: field,
    },
  };
}

function matchesConfiguredFilters(config: Config, field: OpenAlexField): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    field.id,
    field.display_name,
    field.description,
    field.display_name_alternatives?.join(" "),
    field.domain?.id,
    field.domain?.display_name,
    field.subfields?.map((subfield) => [subfield.id, subfield.display_name].filter(Boolean).join(" ")).join(" "),
    field.siblings?.map((sibling) => [sibling.id, sibling.display_name].filter(Boolean).join(" ")).join(" "),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, field: OpenAlexField, params: SubjectListParams): boolean {
  if (!fieldId(field) || !matchesConfiguredFilters(config, field)) return false;
  const subject = subjectFromField(config, field);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

class OpenAlexFieldsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    if (this.config.mailto) url.searchParams.set("mailto", this.config.mailto);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`OpenAlex API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(limit = this.config.limit): Promise<OpenAlexField[]> {
    const payload = await this.requestJson<OpenAlexListResponse>("/fields", {
      search: this.config.search,
      filter: this.config.filter,
      sort: this.config.sort,
      per_page: limit,
    });
    return payload.results ?? [];
  }

  async get(id: string): Promise<OpenAlexField> {
    return this.requestJson<OpenAlexField>(`/fields/${encodePart(shortFieldId(id))}`);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: OpenAlexFieldsClient; config: Config } | null = null;
  const runtime = (): { client: OpenAlexFieldsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new OpenAlexFieldsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list(listLimit(params, config.limit));
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromField(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromField(config, await client.get(parseFieldSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["field", "health-sciences", "life-sciences", "physical-sciences", "social-sciences"],
        status_dispatch_hints: [{ native_status: "health-sciences", status: "done" }],
        custom_fields: [
          "openalex_id",
          "short_id",
          "description",
          "display_name_alternatives",
          "domain",
          "subfields",
          "siblings",
          "ids",
          "works_api_url",
          "works_count",
          "cited_by_count",
          "raw",
        ],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list(1);
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  OpenAlexFieldsClient,
  descriptionFromField,
  labelsFromField,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseFieldSubjectId,
  priorityFromField,
  shortFieldId,
  statusFromField,
  subjectFromField,
  titleFromField,
  toIso,
  fieldId,
  fieldSubjectId,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "OpenAlex fields subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "OPENALEX_FIELD_SEARCH", description: `Optional OpenAlex field search query. Defaults to ${DEFAULT_SEARCH}.`, required: false },
    { name: "OPENALEX_API_URL", description: `Optional OpenAlex API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "OPENALEX_FIELD_FILTER", description: "Optional OpenAlex fields filter expression.", required: false },
    { name: "OPENALEX_FIELD_SORT", description: "Optional OpenAlex fields sort expression.", required: false },
    { name: "OPENALEX_FIELD_LOCAL_QUERY", description: "Optional local text query applied to fields after fetch.", required: false },
    { name: "OPENALEX_FIELD_LIMIT", description: "Optional maximum field count from 1 to 100. Defaults to 25.", required: false },
    { name: "OPENALEX_MAILTO", description: "Optional contact email sent to OpenAlex polite pool.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
