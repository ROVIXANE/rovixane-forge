/**
 * Type declarations for the adjacent plain-JS shared validator
 * (buildValidation.shared.js). Deno pairs a `.js` module with a sibling
 * `.d.ts` for type checking.
 *
 * The `.js` file is a verbatim copy of `src/utils/buildValidation.shared.js`
 * (the canonical implementation shared with the browser bundle and the Node
 * server). Do not edit the copy by hand — copy it again from the source
 * and keep this declaration in sync with its exports.
 */

export interface BoardLike {
  id: string;
  name: string;
  fqbn: string;
  family: string;
  verified: boolean;
  verificationNote?: string;
}

export type BoardResolver = (boardId: string) => BoardLike | undefined;

export interface SanitizedFile {
  name: string;
  content: string;
}

export interface SanitizedRequest {
  buildId: string;
  boardId: string;
  fqbn: string;
  files: SanitizedFile[];
  libraries: string[] | undefined;
}

export type ValidateBuildRequestResult =
  | { valid: true; sanitizedRequest: SanitizedRequest }
  | { valid: false; error: string; code: string };

export declare function createBoardResolver(
  boards: BoardLike[],
): BoardResolver;

export declare function validateBuildRequest(
  request: unknown,
  resolveBoard: BoardResolver,
): ValidateBuildRequestResult;

export declare function isBoardCompilationSupported(
  board: BoardLike | undefined,
): boolean;

export declare const ALLOWED_EXTENSIONS: Set<string>;
export declare const MAX_FILES: number;
export declare const MAX_FILE_SIZE_BYTES: number;
export declare const MAX_TOTAL_SIZE_BYTES: number;
export declare const MAX_FILENAME_LENGTH: number;
export declare const MAX_LIBRARIES: number;
