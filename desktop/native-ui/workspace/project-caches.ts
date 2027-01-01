import type { RecordData } from "../workspace";
import type { createCaseSession } from "../case-session";
import type { DirectoryListState } from "../directory-list-state";
import type { readLocalGraphQLSchema } from "../../../src/shared/graphql-schema-model.js";

// Keep map identities stable for components holding a reference across project switches.
export function createProjectCaches() {
  const directoryLists = new Map<string, DirectoryListState>();
  const documentViews = new Map<
    string,
    {
      editing?: boolean;
      focusSource?: boolean;
      linked?: boolean;
      sourceTop?: number;
      previewTop?: number;
      start?: number;
      end?: number;
    }
  >();
  const unsentSections = new Map<string, string>();
  const responseEncodings = new Map<string, string>();
  const exampleSelections = new Map<string, string>();
  const scriptViews = new Map<
    string,
    { scriptOpen?: boolean; folded?: boolean }
  >();
  const inactiveAuth = new Map<string, Map<string, RecordData>>();
  const designResponseViews = new Map<string, RecordData>();
  const caseSessions = new Map<string, ReturnType<typeof createCaseSession>>();
  const loadOptions = new Map<
    string,
    {
      mode: string;
      duration: string;
      count: string;
      concurrency: string;
      csv: string;
      file: string;
      dataEnabled: boolean;
      logs: boolean;
    }
  >();
  const loadDrafts = new Map<string, RecordData>();
  const descriptionViews = new Map<
    string,
    { open: boolean; linked: boolean; sourceTop: number; previewTop: number }
  >();
  const localGraphQLSchemas = new Map<
    string,
    ReturnType<typeof readLocalGraphQLSchema>
  >();
  const resultRecency = new Set<string>();
  const resultVersions = new Map<string, number>();
  const pathOwners = new Map<
    string,
    { revision: unknown; rows: Map<RecordData, string> }
  >();

  function clearEditorDrafts() {
    inactiveAuth.clear();
    exampleSelections.clear();
    scriptViews.clear();
    unsentSections.clear();
    responseEncodings.clear();
    designResponseViews.clear();
    caseSessions.clear();
    loadOptions.clear();
    loadDrafts.clear();
  }

  return {
    directoryLists,
    documentViews,
    unsentSections,
    responseEncodings,
    exampleSelections,
    scriptViews,
    inactiveAuth,
    designResponseViews,
    caseSessions,
    loadOptions,
    loadDrafts,
    descriptionViews,
    localGraphQLSchemas,
    resultRecency,
    resultVersions,
    pathOwners,
    clearEditorDrafts,
  };
}
