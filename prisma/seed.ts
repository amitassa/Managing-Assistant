import { prisma } from "../src/lib/prisma";
import { ensureUpcomingOccurrences } from "../src/services/occurrence.service";

function weeksFromToday(offset: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset * 7);
  return d;
}

async function main() {
  // Every system and team belongs to a section, so it has to exist first. The name matches
  // the one the add_sections_and_users migration backfills onto pre-existing rows.
  const section = await prisma.section.create({ data: { name: "מדור ברירת מחדל" } });

  const [resourceSystem] = await Promise.all([
    prisma.system.create({ data: { name: "מערכת ניהול משאבים", sectionId: section.id } }),
    prisma.system.create({ data: { name: "מערכת חיוב", sectionId: section.id } }),
    prisma.system.create({ data: { name: "מערכת CRM", sectionId: section.id } }),
  ]);

  const [infraTeam] = await Promise.all([
    prisma.team.create({ data: { name: "צוות תשתיות", sectionId: section.id } }),
    prisma.team.create({ data: { name: "צוות פיתוח מוצר", sectionId: section.id } }),
  ]);

  const project = await prisma.project.create({
    data: {
      systemId: resourceSystem.id,
      name: "מיגרציית מערכת ניהול משאבים",
      purpose: "מעבר מהמערכת הישנה למערכת חדשה מבוססת ענן",
      output: "מערכת ניהול משאבים חדשה בסביבת ייצור",
      measurableKPIs: "99.9% זמינות, זמן תגובה מתחת ל-200ms",
      confluenceUrl: "https://confluence.example.com/display/RESMIG",
      currentDeadline: new Date("2026-12-31"),
      managerName: "דנה כהן",
      seniorSponsorName: "אבי לוי",
      leadTeamLeaderName: "רועי מזרחי",
      entities: {
        create: [
          { teamId: infraTeam.id, roleInProject: "אחראי על פריסה וסביבות", entityType: "Team" },
          { name: "מחלקת אבטחת מידע", roleInProject: "אישור אבטחתי", entityType: "Dept" },
          { name: "חברת פינטק בע\"מ", roleInProject: "לקוח פיילוט", entityType: "Client" },
        ],
      },
    },
  });

  const backendEpic = await prisma.epic.create({
    data: {
      projectId: project.id,
      name: "פיתוח שכבת שרת",
      description: "בניית ה-API והלוגיקה העסקית",
    },
  });

  // Recurring items get a couple of past occurrences seeded manually (as history), then
  // ensureUpcomingOccurrences tops each one up to its future window automatically — same
  // as what happens on every real project fetch.
  const standup = await prisma.scheduleItem.create({
    data: {
      epicId: backendEpic.id,
      title: "עמידה שבועית - צוות שרת",
      purpose: "סנכרון התקדמות ותיאום חסמים",
      ownerName: "רועי מזרחי",
      facilitatorName: "נועה שגיא",
      scheduleType: "Recurring",
      durationMinutes: 30,
      recurrenceRule: "WEEKLY",
      isInvited: true,
      occurrences: {
        create: [{ occurrenceDate: weeksFromToday(-2) }, { occurrenceDate: weeksFromToday(-1) }],
      },
    },
  });
  await ensureUpcomingOccurrences(standup.id);

  await prisma.scheduleItem.create({
    data: {
      epicId: backendEpic.id,
      title: "סשן תכנון ארכיטקטורה",
      purpose: "סגירת החלטות עיצוב לפני תחילת הפיתוח",
      ownerName: "דנה כהן",
      facilitatorName: "רועי מזרחי",
      scheduleType: "OneTime",
      durationMinutes: 120,
      isInvited: false,
    },
  });

  // Demonstrates the "ended" state: a stopped series, no future occurrences, kept for history.
  const oldCodeReview = await prisma.scheduleItem.create({
    data: {
      epicId: backendEpic.id,
      title: "סקירת קוד ישנה",
      purpose: "סקירת קוד לפני המעבר לתהליך החדש",
      ownerName: "רועי מזרחי",
      facilitatorName: "דנה כהן",
      scheduleType: "Recurring",
      durationMinutes: 20,
      recurrenceRule: "WEEKLY",
      isInvited: true,
      isEnded: true,
      occurrences: {
        create: [{ occurrenceDate: weeksFromToday(-6) }, { occurrenceDate: weeksFromToday(-5) }],
      },
    },
  });

  const uiEpic = await prisma.epic.create({
    data: {
      projectId: project.id,
      name: "עיצוב וממשק משתמש",
      description: "בניית מסכי הניהול ולוחות הבקרה",
    },
  });

  const designReview = await prisma.scheduleItem.create({
    data: {
      epicId: uiEpic.id,
      title: "סקירת עיצוב שבועית",
      purpose: "אישור מסכים מול בעלי עניין",
      ownerName: "דנה כהן",
      facilitatorName: "מאיה אור",
      scheduleType: "Recurring",
      durationMinutes: 45,
      recurrenceRule: "WEEKLY",
      isInvited: true,
      occurrences: {
        create: [{ occurrenceDate: weeksFromToday(-1) }],
      },
    },
  });
  await ensureUpcomingOccurrences(designReview.id);

  await prisma.deadlineHistory.create({
    data: {
      projectId: project.id,
      oldDeadline: new Date("2026-09-30"),
      newDeadline: new Date("2026-12-31"),
      reasonForChange: "עיכוב באישור התקציב הרבעוני",
    },
  });

  console.log(
    `נזרעו נתונים לדוגמה: פרויקט "${project.name}" עם 2 צירים (${backendEpic.name}, ${uiEpic.name}), ` +
      `${standup.title}, ${designReview.title} ו-${oldCodeReview.title} (הסתיים) עם זימונים לדוגמה`
  );
}

main()
  .catch((err) => {
    console.error("שגיאה בזריעת הנתונים:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
