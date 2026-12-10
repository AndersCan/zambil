import type {
  CreatedNote,
  CreateNoteText,
  NewNoteRequest,
  RenameNoteOptions,
  RenameNoteText,
  SaveRefused,
} from "./host-types.ts";
import { type Either, left } from "@zambil/core/either";
import type { Note } from "@zambil/core/note";

/** What the fakes answer. Left out, a create is refused and a rename is refused, each with a message that says the test did not expect it. */
export interface FormFakesOptions {
  create?: Either<string, CreatedNote>;
  rename?: Either<SaveRefused, string>;
}

/** One call of the fake rename. */
export interface RenameCall {
  note: Note;
  options: RenameNoteOptions;
}

/** Fakes of `CreateNoteText` and `RenameNoteText` for tests, and the calls they got. */
export interface FormFakes {
  create: CreateNoteText;
  rename: RenameNoteText;
  creates: NewNoteRequest[];
  renames: RenameCall[];
}

/** Fakes that record each call and give the fixed answers; they write nothing. */
export function formFakes(answers: FormFakesOptions = {}): FormFakes {
  const creates: NewNoteRequest[] = [];
  const renames: RenameCall[] = [];
  const createAnswer = answers.create ?? left("create is not part of this test");
  const renameAnswer =
    answers.rename ?? left({ kind: "refused", message: "rename is not part of this test" });
  return {
    creates,
    renames,
    create: (request) => {
      creates.push(request);
      return Promise.resolve(createAnswer);
    },
    rename: (note: Note, options: RenameNoteOptions) => {
      renames.push({ note, options });
      return Promise.resolve(renameAnswer);
    },
  };
}
