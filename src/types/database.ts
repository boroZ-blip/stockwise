/** Row and enum types for the tables Phase 1 reads. */

export const ACCOUNT_STATUSES = ["active", "deactivated"] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** `user_account` row joined with its `role`. */
export type AccountWithRole = {
  user_id: string;
  full_name: string;
  username: string;
  email: string;
  mobile_number: string | null;
  status: AccountStatus;
  role: {
    role_id: number;
    role_name: string;
  } | null;
};
