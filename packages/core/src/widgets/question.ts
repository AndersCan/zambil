/** One question of a `zambil-questions` block. `answer` is left out while it is unanswered. */
export interface Question {
  id: string;
  ask: string;
  options: string[];
  recommend?: string;
  answer?: string;
}
