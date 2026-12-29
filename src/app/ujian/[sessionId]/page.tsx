import type { Metadata } from "next";
import { Suspense } from "react";
import ExamClient, { ExamSkeleton } from "./exam-client";

export const metadata: Metadata = {
  title: "Ujian | Portal CBT Try Out TKA SD & LMS",
};

async function ExamLoader({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  return <ExamClient sessionId={sessionId} />;
}

export default function UjianPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  return (
    <Suspense fallback={<ExamSkeleton />}>
      <ExamLoader params={params} />
    </Suspense>
  );
}
