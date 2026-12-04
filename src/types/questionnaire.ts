export type Questionnaire = {
  id: string;
  slug: string;
  title: string;
  status: string;
  subject_type: string;

  [key: string]: unknown;
};
