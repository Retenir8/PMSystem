from __future__ import annotations

from collections.abc import Awaitable, Callable

from .state import AgentState

NodeHandler = Callable[[AgentState], Awaitable[AgentState]]


class AgentWorkflowGraph:
    def __init__(self, nodes: dict[str, NodeHandler]) -> None:
        self.nodes = nodes
        self._initial_graph = None
        self._feedback_graph = None

    async def run_initial(self, state: AgentState) -> AgentState:
        compiled = self._get_initial_graph()
        if compiled is not None:
            return await compiled.ainvoke(state)

        state = await self.nodes["agent_a"](state)
        state = await self.nodes["agent_b"](state)
        return await self.nodes["agent_c"](state)

    async def run_feedback(self, state: AgentState) -> AgentState:
        compiled = self._get_feedback_graph()
        if compiled is not None:
            return await compiled.ainvoke(state)

        state = await self.nodes["agent_d"](state)
        next_node = state.get("next_node", "end")
        if next_node == "agent_a":
            state = await self.nodes["agent_a"](state)
            state = await self.nodes["agent_b"](state)
            return await self.nodes["agent_c"](state)
        if next_node == "agent_b":
            state = await self.nodes["agent_b"](state)
            return await self.nodes["agent_c"](state)
        return state

    def _get_initial_graph(self):  # noqa: ANN202 - optional dependency object
        if self._initial_graph is not None:
            return self._initial_graph

        graph_tools = self._load_langgraph()
        if graph_tools is None:
            return None
        StateGraph, START, END = graph_tools

        workflow = StateGraph(AgentState)
        workflow.add_node("agent_a", self.nodes["agent_a"])
        workflow.add_node("agent_b", self.nodes["agent_b"])
        workflow.add_node("agent_c", self.nodes["agent_c"])
        workflow.add_edge(START, "agent_a")
        workflow.add_edge("agent_a", "agent_b")
        workflow.add_edge("agent_b", "agent_c")
        workflow.add_edge("agent_c", END)
        self._initial_graph = workflow.compile()
        return self._initial_graph

    def _get_feedback_graph(self):  # noqa: ANN202 - optional dependency object
        if self._feedback_graph is not None:
            return self._feedback_graph

        graph_tools = self._load_langgraph()
        if graph_tools is None:
            return None
        StateGraph, START, END = graph_tools

        workflow = StateGraph(AgentState)
        workflow.add_node("agent_a", self.nodes["agent_a"])
        workflow.add_node("agent_b", self.nodes["agent_b"])
        workflow.add_node("agent_c", self.nodes["agent_c"])
        workflow.add_node("agent_d", self.nodes["agent_d"])
        workflow.add_edge(START, "agent_d")
        workflow.add_edge("agent_a", "agent_b")
        workflow.add_edge("agent_b", "agent_c")
        workflow.add_edge("agent_c", END)
        workflow.add_conditional_edges(
            "agent_d",
            route_after_review,
            {"agent_a": "agent_a", "agent_b": "agent_b", "end": END},
        )
        self._feedback_graph = workflow.compile()
        return self._feedback_graph

    @staticmethod
    def _load_langgraph():  # noqa: ANN205 - optional dependency object
        try:
            from langgraph.graph import END, START, StateGraph
        except ImportError:
            return None
        return StateGraph, START, END


def route_after_review(state: AgentState) -> str:
    return state.get("next_node", "end")
