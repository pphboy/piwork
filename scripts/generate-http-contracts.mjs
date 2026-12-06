// Regenerate Go DTOs and oracle fixtures from the frozen native schema source.
// Node is a build tool only; no TS code is loaded by Go programs.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { Check } from "typebox/value";
import { modelManagementSchemas } from "../packages/contracts/dist/ai-model-management.js";
import * as chatSchemas from "../packages/contracts/dist/chat-controls.js";
import * as imageSchemas from "../packages/contracts/dist/chat-images.js";
import * as historySchemas from "../packages/contracts/dist/session-history.js";
import * as sessionManagementSchemas from "../packages/contracts/dist/session-management.js";
import * as onboardingSchemas from "../packages/contracts/dist/web-onboarding.js";
import * as productSchemas from "../packages/contracts/dist/product-info.js";
import * as logExportSchemas from "../packages/contracts/dist/log-export.js";
import * as skillContentSchemas from "../packages/contracts/dist/skill-content.js";
import * as workSettingsSchemas from "../packages/contracts/dist/work-settings.js";
import { SubmitRunInputSchema, AgentRequestRetryQuerySchema, AgentRequestRetrySubmissionSchema } from "../packages/contracts/dist/work-feedback.js";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";

const root = resolve(import.meta.dirname, "..");
const modelApis = Object.fromEntries(builtinProviders().flatMap(provider => provider.getModels().map(model => [`${provider.id}/${model.id}`, model.api])).sort(([a],[b]) => a.localeCompare(b)));
await writeFile(resolve(root,"internal/coreapp/model-sdk-catalog.json"), `${JSON.stringify(modelApis,null,2)}\n`);
const schemas = JSON.parse(await readFile(resolve(root, "internal/contracts/schemas.json"), "utf8"));
// The frozen base also contains historical DTOs; retire the removed setup gate.
for (const name of ["WebSetupProofInputSchema", "WebSetupSessionSchema", "WebSetupLinkSchema"]) delete schemas[name];
const privateAdminStatus = structuredClone(schemas.AdminStatusSchema);
privateAdminStatus.properties.adminApiVersion.const = 2;
privateAdminStatus.properties.state.anyOf = privateAdminStatus.properties.state.anyOf.filter(item => item.const !== "ADMIN_REQUIRED");
delete privateAdminStatus.properties.checks.properties.administrator;
privateAdminStatus.properties.checks.required = privateAdminStatus.properties.checks.required.filter(name => name !== "administrator");
schemas.PrivateAdminStatusSchema = privateAdminStatus;
Object.assign(schemas, modelManagementSchemas);
Object.assign(schemas, Object.fromEntries(Object.entries(onboardingSchemas).filter(([name])=>name.endsWith("Schema"))));
Object.assign(schemas, Object.fromEntries(Object.entries(chatSchemas).filter(([name])=>name.endsWith("Schema"))));
Object.assign(schemas, Object.fromEntries(Object.entries(imageSchemas).filter(([name])=>name.endsWith("Schema"))));
Object.assign(schemas, Object.fromEntries(Object.entries(historySchemas).filter(([name])=>name.endsWith("Schema"))));
Object.assign(schemas, Object.fromEntries(Object.entries(sessionManagementSchemas).filter(([name])=>name.endsWith("Schema"))));
Object.assign(schemas, Object.fromEntries(Object.entries(productSchemas).filter(([name])=>name.endsWith("Schema"))));
Object.assign(schemas, Object.fromEntries(Object.entries(logExportSchemas).filter(([name])=>name.endsWith("Schema"))));
Object.assign(schemas, Object.fromEntries(Object.entries(skillContentSchemas).filter(([name])=>name.endsWith("Schema"))));
Object.assign(schemas, Object.fromEntries(Object.entries(workSettingsSchemas).filter(([name])=>name.endsWith("Schema"))));
schemas.SubmitRunInputSchema = SubmitRunInputSchema;
schemas.AgentRequestRetryQuerySchema = AgentRequestRetryQuerySchema;
schemas.AgentRequestRetrySubmissionSchema = AgentRequestRetrySubmissionSchema;
schemas.AgentRuntimeConfigSchema.properties.model.properties.api = schemas.ModelApiSchema;
schemas.AgentRuntimeConfigSchema.properties.model.properties.capabilities = schemas.ModelCapabilitiesSchema;
// Known archived history formats retain exact readers and controlled upgrades.
const historyMigration = schemas.WorkHistoryMigrationSchema;
historyMigration.properties.fromSchema = { anyOf: [4,5,6,7].map(value=>({type:"number",const:value})) };
historyMigration.properties.toSchema = {anyOf:[5,6,7,8].map(value=>({type:"number",const:value}))};
schemas.AgentRuntimeConfigSchema.properties.historyMigration = historyMigration;
schemas.PortableWorkSpecSchema.properties.compatibility.properties.workHistorySchema = { anyOf: [4,5,6,7,8].map(value => ({type:"number",const:value})) };
schemas.AdminRuntimeLegacyInputSchema ??= schemas.AdminRuntimeInputSchema;
schemas.AdminRuntimeInputSchema = { anyOf: [schemas.AdminRuntimeLegacyInputSchema, schemas.AdminRuntimeSelectionSchema] };
schemas.AdminDefaultWorkPatchSchema.properties.modelRef = schemas.ResourceIdSchema;
schemas.WorkBindingRequirementsSchema.properties.models.items.properties.api = schemas.ModelApiSchema;
schemas.WorkBindingRequirementsSchema.properties.models.items.properties.capabilities = schemas.ModelCapabilitiesSchema;
schemas.PortableWorkSpecSchema.properties.bindings = schemas.WorkBindingRequirementsSchema;
schemas.UploadedWorkPackageSchema.properties.bindingRequirements = schemas.WorkBindingRequirementsSchema;
// Keep strict wire versions separate from the shared in-process content model.
const workV1 = structuredClone(schemas.PortableWorkSpecV1Schema ?? schemas.PortableWorkSpecSchema);
workV1.properties.compatibility = structuredClone(schemas.PortableWorkSpecSchema.properties.compatibility);
workV1.properties.bindings = structuredClone(schemas.WorkBindingRequirementsSchema);
const workV2 = structuredClone(workV1);
workV2.properties.formatVersion = { type: "number", const: 2 };
const storedBlob = workV2.properties.blobs.items;
storedBlob.properties.encoding = { anyOf: [{ type: "string", const: "raw" }, { type: "string", const: "zstd" }] };
storedBlob.properties.storedSize = structuredClone(storedBlob.properties.size);
storedBlob.required.push("encoding", "storedSize");
schemas.PortableWorkSpecV1Schema = workV1;
schemas.PortableWorkSpecV2Schema = workV2;
schemas.WorkBlobSchema = structuredClone(storedBlob);
schemas.WorkBlobSchema.required = ["digest", "size", "kinds"];
schemas.PortableWorkSpecSchema = structuredClone(workV1);
schemas.PortableWorkSpecSchema.properties.formatVersion = { anyOf: [{ type: "number", const: 1 }, { type: "number", const: 2 }] };
schemas.PortableWorkSpecSchema.properties.blobs.items = schemas.WorkBlobSchema;

for (const variant of schemas.AdminRuntimeViewSchema.anyOf) {
  if (variant.properties?.configured?.const === true) variant.properties.modelRef = schemas.ResourceIdSchema;
}

const named = Object.fromEntries(Object.entries(schemas).sort(([a], [b]) => a.localeCompare(b)));
const out = resolve(root, "internal/contracts");
await mkdir(`${out}/testdata`, { recursive: true });
await writeFile(`${out}/history_limits_generated.go`, `// Code generated by scripts/generate-http-contracts.mjs; DO NOT EDIT.\npackage contracts\nconst HistoryProfile = ${JSON.stringify(historySchemas.HISTORY_PROFILE)}\nconst HistoryResponseProfile = ${JSON.stringify(historySchemas.HISTORY_RESPONSE_PROFILE)}\nconst (\n${Object.entries(historySchemas.HISTORY_LIMITS).map(([key,value])=>`History${key[0].toUpperCase()+key.slice(1)} = ${value}`).join("\n")}\n)\n`);
execFileSync("gofmt", ["-w", `${out}/history_limits_generated.go`]);
await writeFile(`${out}/schemas.json`, `${JSON.stringify(named, null, 2)}\n`);
const workPublic = resolve(root, "internal/workpackage/schema");
await mkdir(workPublic, { recursive: true });
for (const version of [1, 2]) {
  await writeFile(`${workPublic}/manifest-v${version}.schema.json`, `${JSON.stringify(named[`PortableWorkSpecV${version}Schema`], null, 2)}\n`);
}

const identities = new Map(Object.entries(named).map(([name, schema]) => [JSON.stringify(schema), name.replace(/Schema$/, "")]));
const fieldName = name => {
  const text = name.replace(/_([a-z])/g, (_, x) => x.toUpperCase());
  return text[0].toUpperCase() + text.slice(1);
};
function goType(schema, top = false) {
  if (!top && identities.has(JSON.stringify(schema))) return identities.get(JSON.stringify(schema));
  if (schema.anyOf) {
    const types = [...new Set(schema.anyOf.map(s => goType(s, true)))];
    return types.length === 1 ? types[0] : "json.RawMessage";
  }
  switch (schema.type) {
    case "string": return "string";
    case "boolean": return "bool";
    case "integer": return "int64";
    case "number": return "float64";
    case "array": return Array.isArray(schema.items) ? "[]json.RawMessage" : `[]${goType(schema.items ?? {})}`;
    case "object": {
      if (!schema.properties) return "map[string]json.RawMessage";
      const fields = Object.entries(schema.properties).map(([name, property]) => {
        const optional = !(schema.required ?? []).includes(name);
        return `${fieldName(name)} ${optional ? `Field[${goType(property)}]` : goType(property)} \`json:"${name}${optional ? ",omitzero" : ""}"\``;
      });
      return `struct {\n${fields.join("\n")}\n}`;
    }
    default: return "json.RawMessage";
  }
}
await writeFile(`${out}/dto_generated.go`, `// Code generated by scripts/generate-http-contracts.mjs; DO NOT EDIT.\npackage contracts\nimport "encoding/json"\n${Object.entries(named).map(([name, schema]) => {
  const type = goType(schema, true);
  return `type ${name.replace(/Schema$/, "")} ${type === "json.RawMessage" ? "= " : ""}${type}\n`;
}).join("\n")}`);
execFileSync("gofmt", ["-w", `${out}/dto_generated.go`]);
await writeFile(`${out}/dto_generated_test.go`, `// Code generated by scripts/generate-http-contracts.mjs; DO NOT EDIT.\npackage contracts\nimport ("testing"; "encoding/json"; "os"; "strings"; "reflect")\nfunc TestGeneratedDTOWireRoundTrip(t *testing.T) {\nraw, err := os.ReadFile("testdata/ts-validation.json"); if err != nil { t.Fatal(err) }; var fixtures []struct { Schema string; Case string; JSON string }; if json.Unmarshal(raw,&fixtures) != nil { t.Fatal("invalid fixtures") }; for _, fixture := range fixtures { if fixture.Case != "baseline" { continue }; t.Run(fixture.Schema,func(t *testing.T) { var target any; switch fixture.Schema {\n${Object.keys(named).map(name => `case "${name}": value, err := Decode[${name.replace(/Schema$/, "")}](strings.NewReader(fixture.JSON), fixture.Schema, 2<<20); if err != nil { t.Fatal(err) }; target = value`).join("\n")}\n}; encoded, err := json.Marshal(target); if err != nil { t.Fatal(err) }; got, err := ParseJSON(strings.NewReader(string(encoded)),2<<20); if err != nil { t.Fatal(err) }; want, _ := ParseJSON(strings.NewReader(fixture.JSON),2<<20); if !reflect.DeepEqual(got,want) { t.Fatalf("DTO changed wire payload: %s -> %s",fixture.JSON,encoded) }; }) }\n}\n`);
execFileSync("gofmt", ["-w", `${out}/dto_generated_test.go`]);

const patternSamples = {
  "^package:piwork-brain:(?!brain_feedback$|brain_package_update$)[a-zA-Z][a-zA-Z0-9_-]{0,63}$": "package:piwork-brain:brain_review_probe",
  "^sha256:[a-f0-9]{64}$": `sha256:${"a".repeat(64)}`,
  "^[a-f0-9]{64}$": "a".repeat(64),
  "^[0-9]{4}-[0-9]{2}-[0-9]{2}T": "2026-09-30T00:00:00Z",
  "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z$": "2026-09-30T00:00:00Z",
  "^package:(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*:[A-Za-z0-9_-]{1,64}$": "package:example:read",
  "^[0-9]+$": "0", "^[A-Z][A-Z0-9_]*$": "OK", "^[A-Z][A-Z0-9_]+$": "OK",
};
function sample(s) {
  if ("const" in s) return s.const;
  if (s.anyOf) {
    for (const alternative of s.anyOf) { const result = sample(alternative); if (Check(s, result)) return result; }
    throw new Error("No union sample");
  }
  switch (s.type) {
    case "null": return null;
    case "string": return patternSamples[s.pattern] ?? (s.format === "date-time" ? "2026-09-30T00:00:00Z" : "a".repeat(Math.max(1, s.minLength ?? 0)));
    case "number": case "integer": return s.minimum ?? 0;
    case "boolean": return false;
    case "array": return Array.isArray(s.items) ? s.items.map(sample) : Array.from({ length: s.minItems ?? 0 }, () => sample(s.items));
    case "object": {
      const result = Object.fromEntries((s.required ?? []).map(key => [key, sample(s.properties[key])]));
      if (Object.keys(result).length < (s.minProperties ?? 0)) {
        for (const [key, value] of Object.entries(s.properties ?? {})) { result[key] = sample(value); if (Object.keys(result).length >= s.minProperties) break; }
      }
      return result;
    }
    default: return {};
  }
}
const fixtures = [];
for (const [schema, definition] of Object.entries(named)) {
  const valid = sample(definition);
  if (!Check(definition, valid)) throw new Error(`Invalid sample ${schema}: ${JSON.stringify(valid)}`);
  const add = (caseName, value) => fixtures.push({ schema, case: caseName, json: JSON.stringify(value), valid: Check(definition, value) });
  add("baseline", valid);
  if (schema === "HistorySegmentSchema") {
    for (const toolCallId of ["call_fixture|fc_fixture", "provider/call+opaque=", "x".repeat(1024), "", "x".repeat(1025)]) {
      add(`provider-call-id-${toolCallId.length}-${fixtures.length}`, { ...valid, type: "tool-call", toolCallId, toolName: "read" });
    }
  }
  add("null", null);
  add("empty-object", {});
  add("empty-array", []);
  if (valid && typeof valid === "object" && !Array.isArray(valid)) {
    add("unknown-field", { ...valid, unexpected: "private-test-value" });
    for (const [field, s] of Object.entries(definition.properties ?? {})) {
      const absent = { ...valid }; delete absent[field]; add(`absent-${field}`, absent);
      add(`null-${field}`, { ...valid, [field]: null });
      add(`empty-${field}`, { ...valid, [field]: s.type === "array" ? [] : "" });
      if (s.type === "boolean") add(`false-${field}`, { ...valid, [field]: false });
      if (s.type === "string") {
        for (const value of ["中文", "😀", "é", "e\\u0301", "\u00a0", "a\n", "a\u2028", "\u0000"]) add(`unicode-${field}-${fixtures.length}`, { ...valid, [field]: value });
      }
      if (s.type === "integer") {
        for (const [label, value] of [["zero", 0], ["minimum", s.minimum ?? 0], ["below-minimum", (s.minimum ?? 0) - 1], ["maximum", s.maximum ?? Number.MAX_SAFE_INTEGER]]) add(`${label}-${field}`, { ...valid, [field]: value });
      }
    }
  }
}
await writeFile(`${out}/testdata/ts-validation.json`, `${JSON.stringify(fixtures, null, 2)}\n`);
await writeFile(`${out}/testdata/history-encoding.json`, `${JSON.stringify(["<>&\u2028\u2029汉😀\u0000\n\\\"", "汉".repeat(10922), "\u0000".repeat(32768)].map(text=>({text,encoded:historySchemas.historyJSON({text})})),null,2)}\n`);
console.log(`Generated ${Object.keys(named).length} Go DTO schemas and ${fixtures.length} TS oracle fixtures.`);
