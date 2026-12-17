import { SignOutButton } from "@clerk/nextjs";
import FileUploadComponent from "./components/file-upload";
import ChatComponent from "./components/chat";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-white px-4">
        <span className="text-sm font-semibold text-slate-800">
          PDF RAG Assistant
        </span>
        <SignOutButton redirectUrl="/">
          <button
            type="button"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700"
          >
            Sign out
          </button>
        </SignOutButton>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-[30vw] items-center justify-center p-4">
          <FileUploadComponent />
        </div>
        <div className="w-[70vw] border-l-2">
          <ChatComponent />
        </div>
      </div>
    </div>
  );
}
