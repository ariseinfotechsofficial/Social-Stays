"use client";

import { AvailabilityCalendar } from "@admin/components/calendar/AvailabilityCalendar";
import { NoAccess } from "@admin/components/NoAccess";
import { PageHeader } from "@admin/components/ui/layout";
import { useCan } from "@admin/lib/session";

export default function CalendarPage() {
  const can = useCan();
  if (!can("calendar")) return <NoAccess />;
  return (
    <>
      <PageHeader title="Calendar" description="Mark villas unavailable for certain dates. Click a free night to block it, or a block to lift it. Guests on the website see blocked nights as unavailable straight away." />
      <AvailabilityCalendar endpoint="/admin/calendar" blocksEndpoint="/admin/calendar/blocks" />
    </>
  );
}
