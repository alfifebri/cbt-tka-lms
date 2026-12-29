export type UserRole = "admin" | "sekolah" | "guru" | "siswa";

export type MaybeRelation<T> = T | T[] | null | undefined;

export interface School {
  id: string;
  name: string;
  npsn: string | null;
  address: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  school_id: string | null;
  nisn: string | null;
  class_name: string | null;
  assigned_session?: number | null;
  created_at?: string;
  schools?: MaybeRelation<{
    id?: string;
    name: string;
    npsn?: string | null;
  }>;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  color_accent: string;
}

export interface QuestionOption {
  key: string;
  text: string;
}

export interface QuestionPublic {
  id: string;
  subject_id: string;
  question_text: string;
  image_url: string | null;
  options: QuestionOption[];
  difficulty: string;
}

export interface Question {
  id: string;
  subject_id: string;
  question_text: string;
  image_url: string | null;
  options: QuestionOption[];
  correct_key: string;
  difficulty: string;
  explanation?: string | null;
  created_at: string;
  subjects?: Subject | null;
}

export interface AttemptReviewItem {
  question_id: string;
  question_text: string;
  image_url: string | null;
  options: QuestionOption[];
  student_answer: string | null;
  correct_key: string;
  is_correct: boolean;
  explanation: string | null;
}

export interface ExamSession {
  id: string;
  title: string;
  subject_id: string;
  session_number: number;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  is_active: boolean;
  created_at: string;
  subjects?: Subject | null;
}

export interface ExamAttempt {
  id: string;
  session_id: string;
  student_id: string;
  answers: Record<string, string>;
  doubt_flags: string[];
  score: number;
  correct_count: number;
  wrong_count: number;
  started_at: string;
  submitted_at: string | null;
  profiles?: MaybeRelation<Profile>;
  exam_sessions?: MaybeRelation<ExamSession>;
}

export interface LmsMaterial {
  id: string;
  subject_id: string;
  title: string;
  description: string | null;
  file_url: string | null;
  file_type: string | null;
  uploaded_by: string | null;
  created_at: string;
  subjects?: Subject | null;
}
