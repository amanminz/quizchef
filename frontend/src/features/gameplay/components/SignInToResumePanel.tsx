import { LogIn } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/common/Button";
import { Card, CardContent } from "@/components/common/Card";

export interface SignInToResumePanelProps {
  /** The name this device believes it was playing under, if it knows one. */
  displayName?: string;
  /** Gives up on the old participation and starts fresh, on purpose. */
  onStartOver: () => void;
}

/**
 * What a signed-in player sees when their login ends mid-quiz.
 *
 * Their account is their only way back in: they hold no resume token, and
 * the server refuses to issue a recovery code for them. So this offers
 * exactly that, and brings them straight back to this quiz afterwards.
 */
export function SignInToResumePanel({ displayName, onStartOver }: SignInToResumePanelProps) {
  const location = useLocation();

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex gap-3">
          <LogIn aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <div role="status" className="space-y-1">
            <p className="font-medium">
              {displayName
                ? `Sign in to get back to ${displayName}'s game`
                : "Sign in to get back to your game"}
            </p>
            <p className="text-sm text-muted-foreground">
              You&rsquo;ve been signed out. Your score and answers are safe — use the same
              account you joined with.
            </p>
          </div>
        </div>

        <Link to="/login" state={{ from: location.pathname }} className="inline-block">
          <Button tabIndex={-1}>Sign in</Button>
        </Link>

        <div className="border-t pt-3">
          {/* Quiet and last, as in ParticipantRecoveryPanel: it gives up a score. */}
          <Button variant="ghost" size="sm" onClick={onStartOver}>
            Start over as a new player
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
