from __future__ import annotations

from alembic import op

revision = "20260505_0002"
down_revision = "20260505_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("hazard_records", "tower_id", nullable=True)
    op.alter_column("hazard_records", "reported_by_worker_id", nullable=True)
    op.alter_column("hazard_attachments", "uploaded_by_worker_id", nullable=True)
    op.alter_column("work_orders", "assigned_worker_id", nullable=True)
    op.alter_column("work_order_feedbacks", "submitted_by_worker_id", nullable=True)
    op.alter_column("graph_state_logs", "hazard_id", nullable=True)
    op.alter_column("graph_state_logs", "work_order_id", nullable=True)


def downgrade() -> None:
    op.alter_column("graph_state_logs", "work_order_id", nullable=False)
    op.alter_column("graph_state_logs", "hazard_id", nullable=False)
    op.alter_column("work_order_feedbacks", "submitted_by_worker_id", nullable=False)
    op.alter_column("work_orders", "assigned_worker_id", nullable=False)
    op.alter_column("hazard_attachments", "uploaded_by_worker_id", nullable=False)
    op.alter_column("hazard_records", "reported_by_worker_id", nullable=False)
    op.alter_column("hazard_records", "tower_id", nullable=False)
