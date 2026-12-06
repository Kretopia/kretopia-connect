// /manage/bookings — the professional's booking workspace: what needs them now, their services and hours, and how clients pay them.
// One workspace is one professional for now. Every rule lives in the database functions; this page shows and asks.
import { useState } from "react";
import { Plus } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { NewBookingDialog } from "@/components/booking/studio/NewBookingDialog";
import { ProjectPanel } from "@/components/booking/studio/ProjectPanel";
import { StudioHours } from "@/components/booking/studio/StudioHours";
import { StudioInbox } from "@/components/booking/studio/StudioInbox";
import { StudioPayments } from "@/components/booking/studio/StudioPayments";
import { StudioPlan } from "@/components/booking/studio/StudioPlan";
import { StudioServices } from "@/components/booking/studio/StudioServices";
import { StudioTrust } from "@/components/booking/studio/StudioTrust";
import { useAuth } from "@/hooks/useAuth";

export default function ManageBookings() {
  const { user, loading } = useAuth();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [refresh, setRefresh] = useState(0);
  if (loading || !user) return <div className="min-h-screen bg-background"><KretopiaLoader label="Loading" fullscreen /></div>;
  const ownerId = user.id;
  return (
    <>
      <SEO title="Bookings — Kretopia" description="Your services, hours, bookings and payments." noindex />
      <FeaturePageHeader eyebrow="Studio" title="Bookings." subtitle="Enquiries, payments to check and what's coming up, in one place." compact />
      <StudioFeatureShell>
        <div className="mx-auto max-w-3xl space-y-4">
          <Tabs defaultValue="inbox">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList className="h-auto flex-wrap">
                <TabsTrigger value="inbox" className="min-h-11">Inbox</TabsTrigger>
                <TabsTrigger value="services" className="min-h-11">Services</TabsTrigger>
                <TabsTrigger value="hours" className="min-h-11">Hours</TabsTrigger>
                <TabsTrigger value="payments" className="min-h-11">Payments</TabsTrigger>
                <TabsTrigger value="trust" className="min-h-11">Reviews</TabsTrigger>
                <TabsTrigger value="plan" className="min-h-11">Plan</TabsTrigger>
              </TabsList>
              <Button type="button" variant="hero" className="min-h-11" onClick={() => setAdding(true)}><Plus className="mr-1 h-4 w-4" aria-hidden="true" />Add a booking</Button>
            </div>
            <TabsContent value="inbox" className="mt-4"><StudioInbox ownerId={ownerId} onOpen={setOpen} refreshKey={refresh} /></TabsContent>
            <TabsContent value="services" className="mt-4"><StudioServices ownerId={ownerId} /></TabsContent>
            <TabsContent value="hours" className="mt-4"><StudioHours ownerId={ownerId} /></TabsContent>
            <TabsContent value="payments" className="mt-4"><StudioPayments ownerId={ownerId} /></TabsContent>
            <TabsContent value="trust" className="mt-4"><StudioTrust ownerId={ownerId} /></TabsContent>
            <TabsContent value="plan" className="mt-4"><StudioPlan ownerId={ownerId} /></TabsContent>
          </Tabs>
        </div>
      </StudioFeatureShell>
      <Sheet open={open !== null} onOpenChange={(o) => { if (!o) setOpen(null); }}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader><SheetTitle className="sr-only">Booking</SheetTitle><SheetDescription className="sr-only">Everything about this booking.</SheetDescription></SheetHeader>
          {open && <div className="pt-4"><ProjectPanel key={open} ownerId={ownerId} projectId={open} onChanged={() => setRefresh((n) => n + 1)} /></div>}
        </SheetContent>
      </Sheet>
      <NewBookingDialog ownerId={ownerId} open={adding} onOpenChange={setAdding} onCreated={(id) => { setRefresh((n) => n + 1); setOpen(id); }} />
    </>
  );
}
