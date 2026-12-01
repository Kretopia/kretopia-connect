-- Points for a credit that is genuinely verified: once per credit, written by the server, never claimed by the credit's owner.
--
-- A credit reaches 'verified' or 'peer' (co-signed) only through an authorized verification RPC or service_role: the guard
-- guard_credit_verification_escalation() (20261028130000) refuses everything else. This migration adds a reward ledger and a trigger on that
-- same transition, so the points follow the legitimate verification and nothing else:
--   * credit_verification_rewards has the credit as its PRIMARY KEY: a credit can be rewarded exactly once, however many times its status
--     is written again (verified -> peer, an edit, a re-run of the verifier, a downgrade and a second verification).
--   * 'verified' is worth 50 points, 'peer' (co-signed) 25. 'pending', 'unverified', 'auto_discovered' and 'rejected' are worth nothing.
--   * the owner can read their own rows and mark one as seen (ack_credit_reward); they cannot insert or change a reward.
--   * points are added to profiles.xp / total_xp and logged in xp_activities, the same ledger award_xp writes. They are not taken back if the
--     credit is later downgraded: a rejected credit stops contributing to the verified portfolio, the history of what was earned stays.
--
-- Not applied to production by the commit that adds this file. The legacy production backend takes SQL only by a reviewed paste.
-- Rollback: DROP TRIGGER trg_credit_verification_reward ON public.credits; DROP FUNCTION public.award_credit_verification();
--           DROP FUNCTION public.ack_credit_reward(uuid); DROP TABLE public.credit_verification_rewards;  (xp already added stays.)

CREATE TABLE IF NOT EXISTS public.credit_verification_rewards (
  credit_id uuid PRIMARY KEY REFERENCES public.credits(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('verified', 'peer')),
  points integer NOT NULL CHECK (points > 0),
  awarded_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz
);

CREATE INDEX IF NOT EXISTS credit_verification_rewards_user_unseen_idx
  ON public.credit_verification_rewards (user_id) WHERE seen_at IS NULL;

ALTER TABLE public.credit_verification_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_verification_rewards FROM anon, authenticated;
GRANT SELECT ON public.credit_verification_rewards TO authenticated;
GRANT ALL ON public.credit_verification_rewards TO service_role;

DROP POLICY IF EXISTS "Owners read their credit rewards" ON public.credit_verification_rewards;
CREATE POLICY "Owners read their credit rewards"
  ON public.credit_verification_rewards FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.award_credit_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_points integer;
  v_inserted integer;
BEGIN
  IF NEW.verification_status NOT IN ('verified', 'peer') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.verification_status IS NOT DISTINCT FROM NEW.verification_status THEN
    RETURN NEW;
  END IF;

  v_points := CASE NEW.verification_status WHEN 'verified' THEN 50 ELSE 25 END;

  INSERT INTO public.credit_verification_rewards (credit_id, user_id, status, points)
  VALUES (NEW.id, NEW.user_id, NEW.verification_status, v_points)
  ON CONFLICT (credit_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  -- Only the first verification of a credit pays.
  IF v_inserted = 1 THEN
    UPDATE public.profiles
       SET xp = COALESCE(xp, 0) + v_points,
           total_xp = COALESCE(total_xp, 0) + v_points,
           updated_at = now()
     WHERE user_id = NEW.user_id;
    INSERT INTO public.xp_activities (user_id, activity_type, xp_earned, description)
    VALUES (NEW.user_id, 'credit_verified', v_points, 'Credit verified: ' || COALESCE(NEW.project_name, 'credit'));
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.award_credit_verification() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_credit_verification_reward ON public.credits;
CREATE TRIGGER trg_credit_verification_reward
  AFTER INSERT OR UPDATE OF verification_status ON public.credits
  FOR EACH ROW EXECUTE FUNCTION public.award_credit_verification();

-- The owner has seen the celebration: it is not shown again.
CREATE OR REPLACE FUNCTION public.ack_credit_reward(p_credit_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.credit_verification_rewards
     SET seen_at = COALESCE(seen_at, now())
   WHERE credit_id = p_credit_id AND user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.ack_credit_reward(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ack_credit_reward(uuid) TO authenticated;
