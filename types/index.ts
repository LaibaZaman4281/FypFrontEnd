/**
 * Shared TypeScript contracts.
 *
 * These describe the payloads the ASP.NET backend already returns - nothing here
 * changes the API. Most fields are optional because several endpoints return
 * slightly different projections of the same entity.
 */

export type UserRole = 'Client' | 'Worker' | 'Company' | 'Police';

export interface LoginResponse {
  token?: string;
  role?: UserRole;
  name?: string;
  picture?: string;
  address?: string;
  phone?: string;
  email?: string;
  clientId?: number;
  workerId?: number;
  companyId?: number;
  policeId?: number;
  latitude?: number;
  longitude?: number;
  message?: string;
}

export interface Session {
  token: string | null;
  role: UserRole | null;
  name: string | null;
  picture: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  clientId: string | null;
  workerId: string | null;
  companyId: string | null;
  policeId: string | null;
}

export interface Habit {
  habitId: number;
  habitName: string;
  [key: string]: any;
}

export interface Category {
  categoryId: number;
  categoryName: string;
}

export interface Skill {
  skillsId: number;
  skillName: string;
}

export interface FiltersData {
  categories?: any[];
  cities?: string[];
  subSkills?: any[];
  habits?: Habit[];
  [key: string]: any;
}

export interface WorkerCard {
  id: string;
  name?: string;
  role?: string;
  city?: string;
  salary?: string;
  phone?: string;
  picture?: string | null;
  rating?: string;
  gender?: string;
  categories?: string[];
  availableStatus?: boolean;
  isFlagged?: boolean;
  isBlocked?: boolean;
  distance?: number | string;
  [key: string]: any;
}

export interface WorkerDetail extends WorkerCard {
  age?: number;
  bio?: string;
  address?: string;
  cnic?: string;
  experiences?: any[];
  habits?: any[];
  skills?: any[];
  reviews?: Review[];
  averageRating?: number | string;
  radius?: number;
  latitude?: number | string;
  longitude?: number | string;
  isCertified?: boolean;
  [key: string]: any;
}

export interface Review {
  reviewId?: number;
  rating?: number;
  comment?: string;
  reviewerRole?: string;
  reviewerName?: string;
  reviewerImage?: string | null;
  reviewDate?: string;
  /** Per-criterion breakdown ({ name, score }) when the backend returns it. */
  criteria?: CriteriaDisplay[];
  /** Selected-skill scores ({ skillsId, name, score }) — separate breakdown. */
  skillRatings?: SkillRatingDisplay[];
  /** Formatted contract window (e.g. "2 m 3 d") on closing reviews. */
  workedPeriod?: string;
  endType?: string;
  [key: string]: any;
}

export interface ReviewsResponse {
  averageRating?: number | string;
  totalReviews?: number;
  reviews?: Review[];
  [key: string]: any;
}

export interface TimeSlot {
  id: number;
  workerId: number;
  startTime: string;
  endTime: string;
  rawStartTime?: string;
  rawEndTime?: string;
  [key: string]: any;
}

export interface ActiveRequest {
  interviewId?: number;
  requestId?: number;
  workerId?: number;
  workerName?: string;
  workerImage?: string | null;
  status?: string;
  workerDecision?: string;
  interviewDate?: string;
  address?: string;
  jobType?: string;
  isResidenceProvided?: boolean;
  slotStartTime?: string;
  slotEndTime?: string;
  /** Skill names snapshotted onto the interview (backend projects string[]). */
  selectedSkills?: string[];
  [key: string]: any;
}

export interface ClientDashboard {
  hiredWorkers?: any[];
  activeContracts?: any[];
  stats?: Record<string, any>;
  [key: string]: any;
}

export interface ResignationSummary {
  resignationId?: number;
  interviewId?: number;
  workerName?: string;
  workerAvatar?: string | null;
  lastWorkingDate?: string;
  submittedDate?: string;
  reason?: string;
  [key: string]: any;
}

export interface ResignationDetail extends ResignationSummary {
  workerId?: number;
  resignationReason?: string;
  [key: string]: any;
}

/* ------------------------------------------------------------------ */
/* Closing reviews (criteria-based) — matches DashboardController's    */
/* ClosingReviewRequest / TerminationRequest / GetReviewCriteria and   */
/* the shapes returned by GetResignationDetail.                        */
/* ------------------------------------------------------------------ */

/** One criterion score in a closing-review submission ({ CriteriaId, Score }). */
export interface CriteriaScore {
  CriteriaId: number;
  Score: number;
}

/**
 * One selected-skill score in a closing-review submission ({ SkillsId, Score }).
 * Backend: `DashboardController.SkillScoreDto`. The server requires exactly one
 * score for every skill in the interview's Interview_Skill snapshot
 * (`BuildSkillRatingsAsync`), so omitting these fails the whole submission.
 */
export interface SkillScore {
  SkillsId: number;
  Score: number;
}

/** A criterion as returned by GET GetReviewCriteria ({ criteriaId, name }). */
export interface ReviewCriteriaItem {
  criteriaId: number;
  name: string;
}

/**
 * A skill selected for one interview, as returned by GET GetReviewCriteria
 * inside `selectedSkills`. Read from the immutable Interview_Skill snapshot.
 */
export interface SelectedSkillItem {
  skillsId: number;
  name: string;
  categoryName?: string | null;
}

/** Per-category group of criteria returned by GetReviewCriteria. */
export interface ReviewCriteriaGroup {
  categoryId: number | null;
  categoryName: string;
  criteria: ReviewCriteriaItem[];
}

/** GET /api/Dashboard/GetReviewCriteria?interviewId= response. */
export interface ReviewCriteriaData {
  interviewId: number;
  workerId: number;
  common: ReviewCriteriaItem[];
  /** Kept as an empty array by the backend for older clients. */
  professions: ReviewCriteriaGroup[];
  /** Skills snapshotted onto this interview — each one must be scored. */
  selectedSkills: SelectedSkillItem[];
  totalCriteria: number;
  totalSkills: number;
  allMandatory: boolean;
}

/** POST /api/Dashboard/ConfirmResignation body (backend: ClosingReviewRequest). */
export interface ClosingReviewRequest {
  InterviewId: number;
  ResignationId?: number | null;
  Comment?: string | null;
  CriteriaScores: CriteriaScore[];
  /** One score per skill in the interview snapshot, or the backend returns 400. */
  SkillScores: SkillScore[];
}

/** POST /api/Dashboard/TerminateContract body (backend: TerminationRequest). */
export interface TerminationRequest {
  InterviewId: number;
  Reason: string;
  Remarks?: string | null;
  CriteriaScores: CriteriaScore[];
  /** One score per skill in the interview snapshot, or the backend returns 400. */
  SkillScores: SkillScore[];
}

/** A displayed criteria breakdown entry ({ name, score }). */
export interface CriteriaDisplay {
  name?: string;
  score?: number;
}

/**
 * A selected-skill score on a saved review, as returned inside every review
 * projection (`skillRatings` — backend `ReviewSkillRatings`). Rendered by
 * ReviewCard as its own breakdown, separate from the generic criteria.
 */
export interface SkillRatingDisplay {
  skillsId?: number;
  name?: string;
  score?: number;
}

/** Review payload as returned inside GetResignationDetail / review lists. */
export interface ClosingReviewDisplay {
  rating?: number;
  comment?: string;
  date?: string;
  workedPeriod?: string;
  criteria?: CriteriaDisplay[];
  skillRatings?: SkillRatingDisplay[];
}

/* ------------------------------------------------------------------ */
/* Interview skill selection — GET Dashboard/GetSkillsForInterview     */
/* ------------------------------------------------------------------ */

/**
 * One skill/category pair this worker has actually offered
 * ({ categoryId, categoryName, skillsId, skillName }).
 */
export interface OfferedSkill {
  categoryId: number;
  categoryName: string;
  skillsId: number;
  skillName: string;
}

/** Offered skills grouped per category, as the picker renders them. */
export interface OfferedSkillGroup {
  categoryId: number;
  categoryName: string;
  skills: OfferedSkill[];
}

/** A selected skill carried back to the booking form. */
export interface SelectedInterviewSkill {
  categoryId: number;
  categoryName: string;
  skillsId: number;
  skillName: string;
}

/* ------------------------------------------------------------------ */
/* Per-skill rating averages — GET Dashboard/GetWorkerDetail           */
/* ------------------------------------------------------------------ */

/** One row of `primarySkillRatings` / `partTimeSkills[].skillRatings`. */
export interface SkillRatingRow {
  skillsId?: number;
  name?: string;
  /** null until a client review has scored this skill. */
  averageRating?: number | null;
  ratingCount?: number;
}

/** A `partTimeSkills` entry: legacy name list + the rating rows. */
export interface PartTimeSkillGroup {
  categoryId?: number | null;
  categoryName?: string;
  /** Legacy string list retained by the backend for compatibility. */
  skills?: string[];
  skillRatings?: SkillRatingRow[];
  averageRating?: number | null;
  ratingCount?: number;
}

/* ------------------------------------------------------------------ */
/* Certificate records — GET CompanyDirectory/GetWorkerCertificates    */
/* ------------------------------------------------------------------ */

export type CertificateRecordType = 'CompanyCertification' | 'CourseCompletion' | string;

/**
 * One merged certificate record (company certifications + course completions),
 * as returned by `GetWorkerCertificates/{workerId}`.
 */
export interface WorkerCertificateRecord {
  certificateId: number;
  certificateType: CertificateRecordType;
  certificateTitle?: string | null;
  evaluationNotes?: string | null;
  courseDescription?: string | null;
  syllabus?: string | null;
  /** "yyyy-MM-dd" */
  issuedDate?: string | null;
  workerName?: string | null;
  workerPicture?: string | null;
  companyName?: string | null;
  courseStartDate?: string | null;
  courseEndDate?: string | null;
  completionDateUtc?: string | null;
  certificateCode?: string | null;
  certificateUrl?: string | null;
  [key: string]: any;
}
