import { AlertCircleIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";

export function Retry({ title, error, retry }: {
  title: string; error: string; retry: () => void;
}) {
  return (
    <Alert variant="destructive" className="text-left">
      <AlertCircleIcon aria-hidden />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
      <AlertAction>
        <Button type="button" variant="outline" size="sm" onClick={retry}>Retry</Button>
      </AlertAction>
    </Alert>
  );
}
