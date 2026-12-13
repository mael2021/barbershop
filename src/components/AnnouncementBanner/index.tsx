import { ClosedDatesNotice } from "@/components/ClosedDatesNotice";
import { getMergedUpcomingClosedDateGroups, useScheduleOverrides } from "@/lib/scheduleOverrides";

export const AnnouncementBanner = () => {
  const { overrides } = useScheduleOverrides();
  const closedGroups = getMergedUpcomingClosedDateGroups(overrides);

  if (closedGroups.length === 0) return null;

  return (
    <div className="-mx-4 border-b border-spray-orange/20 bg-gradient-to-r from-[#1b1a1d] via-[#251f18] to-[#1b1a1d] px-4 py-2.5">
      <div className="mx-auto flex max-w-4xl items-center justify-center">
        <ClosedDatesNotice groups={closedGroups} />
      </div>
    </div>
  );
};
