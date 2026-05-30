import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://api.openalex.org",
  search: "Medicine",
  limit: 25,
};

const field = {
  id: "https://openalex.org/fields/27",
  display_name: "Medicine",
  description: "field of study for diagnosing, treating and preventing disease",
  display_name_alternatives: ["Medical Sciences", "Clinical Medicine"],
  domain: { id: "https://openalex.org/domains/4", display_name: "Health Sciences" },
  subfields: [
    { id: "https://openalex.org/subfields/2702", display_name: "Anatomy" },
    { id: "https://openalex.org/subfields/2703", display_name: "Anesthesiology and Pain Medicine" },
  ],
  siblings: [{ id: "https://openalex.org/fields/36", display_name: "Health Professions" }],
  ids: { openalex: "https://openalex.org/fields/27", wikipedia: "https://en.wikipedia.org/wiki/Medicine" },
  works_api_url: "https://api.openalex.org/works?filter=primary_topic.field.id:27",
  works_count: 52965998,
  cited_by_count: 589539437,
  created_date: "2024-01-23T15:21:08",
  updated_date: "2026-05-30T03:03:50",
};

describe("OpenAlex field helpers", () => {
  it("builds ids", () => {
    expect(fieldId(field)).toBe("https://openalex.org/fields/27");
    expect(shortFieldId(field.id)).toBe("27");
    expect(fieldSubjectId(field.id)).toBe("openalex.field:https%3A%2F%2Fopenalex.org%2Ffields%2F27");
    expect(parseFieldSubjectId("openalex.field:https%3A%2F%2Fopenalex.org%2Ffields%2F27")).toBe(field.id);
    expect(parseFieldSubjectId("27")).toBe("27");
  });

  it("maps fields to subjects", () => {
    const subject = subjectFromField(config, field, "2026-05-30T08:00:00Z");
    expect(subject.id).toBe("openalex.field:https%3A%2F%2Fopenalex.org%2Ffields%2F27");
    expect(subject.kind).toBe("openalex.field");
    expect(subject.title).toBe("Medicine");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("health-sciences");
    expect(subject.assignee).toBe("Health Sciences");
    expect(subject.url).toBe("https://openalex.org/fields/27");
    expect(subject.priority).toBe(1);
    expect(subject.custom?.short_id).toBe("27");
    expect(subject.custom?.subfields).toEqual(field.subfields);
    expect(subject.custom?.works_api_url).toBe(field.works_api_url);
  });

  it("extracts field data", () => {
    expect(titleFromField(field)).toBe("Medicine");
    expect(descriptionFromField(field)).toBe("Health Sciences | field of study for diagnosing, treating and preventing disease | works:52965998 | citations:589539437");
    expect(nativeStatus(field)).toBe("health-sciences");
    expect(nativeStatus({ ...field, domain: { display_name: "Physical Sciences" } })).toBe("physical-sciences");
    expect(statusFromField({})).toBe("ready");
    expect(priorityFromField({ ...field, cited_by_count: 120000 })).toBe(2);
    expect(priorityFromField({ ...field, cited_by_count: 10 })).toBe(3);
    expect(priorityFromField({ ...field, works_count: 0, cited_by_count: 0 })).toBe(4);
  });

  it("labels and filters fields", () => {
    expect(labelsFromField(config, field)).toEqual([
      "openalex",
      "field",
      "health-sciences",
      "search:medicine",
      "domain:health-sciences",
      "subfield:anatomy",
      "subfield:anesthesiology-and-pain-medicine",
    ]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "clinical medicine" }, field)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "2702" }, field)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, field)).toBe(false);
    expect(matchesFilters(config, field, { labels_all: ["openalex", "domain:health-sciences"] })).toBe(true);
  });

  it("normalizes timestamps and limits", () => {
    expect(toIso("2024-01-23T15:27:11")).toBe("2024-01-23T15:27:11.000Z");
    expect(toIso(undefined)).toBeUndefined();
    expect(listLimit({ limit: 5 }, 25)).toBe(5);
    expect(listLimit({ limit: 200 }, 25)).toBe(25);
  });
});
