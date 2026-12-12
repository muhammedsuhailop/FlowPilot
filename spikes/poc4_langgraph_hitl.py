"""POC 4: LangGraph interrupt() + MongoDB checkpointer surviving process restart."""

import argparse
from typing import TypedDict
from langgraph.checkpoint.mongodb import MongoDBSaver
from langgraph.graph import StateGraph, START, END
from langgraph.types import Command, interrupt
from pymongo import MongoClient

MONGO_URI = "mongodb://127.0.0.1:27017"
DB_NAME = "flowpilot_poc"


class ApprovalState(TypedDict):
    tenantId: str
    customerMessage: str
    draftId: str
    decision: str | None
    finalStatus: str | None


def prepare_draft(state: ApprovalState) -> dict:
    return {"draftId": f"DRAFT-{state['tenantId']}-001"}


def human_approval_gate(state: ApprovalState) -> dict:
    payload = interrupt(
        {
            "action": "APPROVE_SERVICE_REQUEST",
            "tenantId": state["tenantId"],
            "draftId": state["draftId"],
        }
    )
    decision = payload["decision"]
    if decision == "APPROVED":
        return {"decision": "APPROVED", "finalStatus": "COMMITTED_SERVICE_REQUEST"}
    return {"decision": "REJECTED", "finalStatus": "REJECTED_NO_BOOKING"}


def build_graph(checkpointer: MongoDBSaver):
    builder = StateGraph(ApprovalState)
    builder.add_node("prepare_draft", prepare_draft)
    builder.add_node("human_approval_gate", human_approval_gate)
    builder.add_edge(START, "prepare_draft")
    builder.add_edge("prepare_draft", "human_approval_gate")
    builder.add_edge("human_approval_gate", END)
    return builder.compile(checkpointer=checkpointer)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--phase", choices=["pause", "resume-approve", "resume-reject", "cleanup"], required=True)
    parser.add_argument("--thread-id", default="poc4_thread_001")
    args = parser.parse_args()

    client = MongoClient(MONGO_URI)
    try:
        if args.phase == "cleanup":
            client.drop_database(DB_NAME)
            print("Cleaned up flowpilot_poc MongoDB database.")
            return

        checkpointer = MongoDBSaver(client, db_name=DB_NAME)
        graph = build_graph(checkpointer)
        config = {"configurable": {"thread_id": args.thread_id}}

        if args.phase == "pause":
            out = graph.invoke(
                {
                    "tenantId": "coolbreeze_001",
                    "customerMessage": "Split AC leaking water in Al Barsha 1, tomorrow morning",
                    "draftId": "",
                    "decision": None,
                    "finalStatus": None,
                },
                config=config,
            )
            assert "__interrupt__" in out, f"Expected interrupt payload, got: {out}"
            print(f"PAUSED cleanly on thread={args.thread_id}, interrupt={out['__interrupt__'][0].value}")
        elif args.phase == "resume-approve":
            out = graph.invoke(Command(resume={"decision": "APPROVED"}), config=config)
            assert out["finalStatus"] == "COMMITTED_SERVICE_REQUEST", out
            print(f"RESUMED (APPROVED) cleanly on thread={args.thread_id}, finalStatus={out['finalStatus']}")
        elif args.phase == "resume-reject":
            out = graph.invoke(Command(resume={"decision": "REJECTED"}), config=config)
            assert out["finalStatus"] == "REJECTED_NO_BOOKING", out
            print(f"RESUMED (REJECTED) cleanly on thread={args.thread_id}, finalStatus={out['finalStatus']}")
    finally:
        client.close()


if __name__ == "__main__":
    main()
