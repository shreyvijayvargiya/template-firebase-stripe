import React, { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import Fuse from "fuse.js";
import {
	DollarSign,
	Search,
	Calendar,
	CheckCircle2,
	XCircle,
	Clock,
	Trash2,
	Mail,
	ArrowUpDown,
	ArrowUp,
	ArrowDown,
} from "lucide-react";
import {
	collection,
	getDocs,
	query,
	orderBy,
	doc,
	deleteDoc,
} from "firebase/firestore";
import { db } from "../../../utils/firebase";
import TableSkeleton from "../../../lib/ui/TableSkeleton";
import ConfirmationModal from "../../../lib/ui/ConfirmationModal";
import { toast } from "react-toastify";

const PAYMENTS_COLLECTION = "payments";

const getAllPayments = async () => {
	try {
		// Try to get payments ordered by createdAt
		let q = query(
			collection(db, PAYMENTS_COLLECTION),
			orderBy("createdAt", "desc")
		);

		let querySnapshot;
		let orderByFailed = false;
		try {
			querySnapshot = await getDocs(q);
		} catch (orderError) {
			// If orderBy fails (e.g., missing index or createdAt field), get all without ordering
			console.warn(
				"Error ordering by createdAt, fetching all payments:",
				orderError
			);
			orderByFailed = true;
			q = query(collection(db, PAYMENTS_COLLECTION));
			querySnapshot = await getDocs(q);
		}

		const payments = [];
		querySnapshot.forEach((doc) => {
			const data = doc.data();
			payments.push({
				id: doc.id,
				...data,
			});
		});

		// Sort manually if orderBy failed or if some payments don't have createdAt
		if (orderByFailed || payments.some((p) => !p.createdAt)) {
			payments.sort((a, b) => {
				// Handle missing createdAt - put them at the end
				if (!a.createdAt && !b.createdAt) return 0;
				if (!a.createdAt) return 1;
				if (!b.createdAt) return -1;

				// Normalize dates
				let dateA, dateB;
				try {
					dateA = a.createdAt?.toDate
						? a.createdAt.toDate()
						: new Date(a.createdAt);
					dateB = b.createdAt?.toDate
						? b.createdAt.toDate()
						: new Date(b.createdAt);

					// Validate dates
					if (isNaN(dateA.getTime())) dateA = new Date(0);
					if (isNaN(dateB.getTime())) dateB = new Date(0);
				} catch (error) {
					console.warn("Error parsing date for payment:", a.id || b.id, error);
					return 0;
				}

				return dateB - dateA; // Descending order
			});
		}

		return payments;
	} catch (error) {
		console.error("Error getting payments:", error);
		throw error;
	}
};

const PaymentsTab = () => {
	const queryClient = useQueryClient();
	const [searchQuery, setSearchQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState("all"); // all, succeeded, failed, pending
	const [showDeleteModal, setShowDeleteModal] = useState(false);
	const [paymentToDelete, setPaymentToDelete] = useState(null);
	const [sortField, setSortField] = useState("createdAt");
	const [sortDirection, setSortDirection] = useState("desc");

	const {
		data: payments = [],
		isLoading,
		error,
	} = useQuery({
		queryKey: ["payments"],
		queryFn: () => getAllPayments(),
	});

	// Delete payment mutation
	const deletePaymentMutation = useMutation({
		mutationFn: async (paymentId) => {
			const paymentRef = doc(db, PAYMENTS_COLLECTION, paymentId);
			await deleteDoc(paymentRef);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["payments"] });
			setShowDeleteModal(false);
			setPaymentToDelete(null);
			toast.success("Payment deleted successfully");
		},
		onError: (error) => {
			console.error("Error deleting payment:", error);
			toast.error("Failed to delete payment. Please try again.");
		},
	});

	const handleDeleteClick = (payment) => {
		setPaymentToDelete(payment);
		setShowDeleteModal(true);
	};

	const handleDeleteConfirm = () => {
		if (paymentToDelete) {
			deletePaymentMutation.mutate(paymentToDelete.id);
		}
	};

	// Configure Fuse.js for payment search
	const fuse = useMemo(() => {
		return new Fuse(payments, {
			keys: ["customerEmail", "paymentId", "customerId", "customerName"],
			threshold: 0.3,
			includeScore: true,
		});
	}, [payments]);

	// Filter payments by search query using Fuse.js
	const searchFilteredPayments = useMemo(() => {
		if (!searchQuery.trim()) {
			return payments;
		}
		return fuse.search(searchQuery).map((result) => result.item);
	}, [searchQuery, fuse, payments]);

	// Filter by status
	const filteredPayments = searchFilteredPayments.filter((payment) => {
		const matchesStatus =
			statusFilter === "all" || payment.status === statusFilter;
		return matchesStatus;
	});

	// Handle column sort
	const handleSort = (field) => {
		if (sortField === field) {
			setSortDirection(sortDirection === "asc" ? "desc" : "asc");
		} else {
			setSortField(field);
			setSortDirection("asc");
		}
	};

	// Get sort icon for column header
	const getSortIcon = (field) => {
		if (sortField !== field) {
			return <ArrowUpDown className="w-3.5 h-3.5 ml-1 text-zinc-400" />;
		}
		return sortDirection === "asc" ? (
			<ArrowUp className="w-3.5 h-3.5 ml-1 text-zinc-900" />
		) : (
			<ArrowDown className="w-3.5 h-3.5 ml-1 text-zinc-900" />
		);
	};

	// Sort filtered payments
	const sortedPayments = [...filteredPayments].sort((a, b) => {
		let aValue, bValue;

		switch (sortField) {
			case "customerName":
				aValue = (a.customerName || "").toLowerCase();
				bValue = (b.customerName || "").toLowerCase();
				break;
			case "amount":
				aValue = a.amount || 0;
				bValue = b.amount || 0;
				break;
			case "status":
				aValue = (a.status || "").toLowerCase();
				bValue = (b.status || "").toLowerCase();
				break;
			case "createdAt":
				aValue = a.createdAt?.toDate
					? a.createdAt.toDate().getTime()
					: new Date(a.createdAt || 0).getTime();
				bValue = b.createdAt?.toDate
					? b.createdAt.toDate().getTime()
					: new Date(b.createdAt || 0).getTime();
				break;
			case "planName":
				aValue = (a.planName || "").toLowerCase();
				bValue = (b.planName || "").toLowerCase();
				break;
			default:
				return 0;
		}

		if (typeof aValue === "string") {
			return sortDirection === "asc"
				? aValue.localeCompare(bValue)
				: bValue.localeCompare(aValue);
		}

		return sortDirection === "asc" ? aValue - bValue : bValue - aValue;
	});

	const formatDate = (date) => {
		if (!date) return "N/A";

		let d;
		try {
			// Handle Firestore Timestamp
			if (date?.toDate && typeof date.toDate === "function") {
				d = date.toDate();
			}
			// Handle Date object
			else if (date instanceof Date) {
				d = date;
			}
			// Handle ISO string or timestamp
			else {
				d = new Date(date);
			}

			// Validate date
			if (isNaN(d.getTime())) {
				return "Invalid Date";
			}

			return d.toLocaleDateString("en-US", {
				year: "numeric",
				month: "short",
				day: "numeric",
				hour: "2-digit",
				minute: "2-digit",
			});
		} catch (error) {
			console.error("Error formatting date:", error, date);
			return "N/A";
		}
	};

	const formatCurrency = (amount, currency = "usd") => {
		// Handle null, undefined, or invalid amounts
		if (amount === null || amount === undefined || isNaN(amount)) {
			return "N/A";
		}
		// Amount is already in dollars (not cents), so don't divide by 100
		// Show $0.00 for free plans instead of N/A
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: currency.toUpperCase(),
		}).format(amount);
	};

	const getStatusBadge = (status) => {
		switch (status) {
			case "succeeded":
				return (
					<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
						<CheckCircle2 className="w-3 h-3" />
						Success
					</span>
				);
			case "failed":
				return (
					<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
						<XCircle className="w-3 h-3" />
						Failed
					</span>
				);
			case "pending":
				return (
					<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
						<Clock className="w-3 h-3" />
						Pending
					</span>
				);
			default:
				return (
					<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-zinc-100 text-zinc-800">
						{status || "Unknown"}
					</span>
				);
		}
	};

	const stats = {
		total: payments.length,
		succeeded: payments.filter((p) => p.status === "succeeded").length,
		failed: payments.filter((p) => p.status === "failed").length,
		pending: payments.filter((p) => p.status === "pending").length,
		totalRevenue: payments
			.filter((p) => p.status === "succeeded")
			.reduce((sum, p) => sum + (p.amount || 0), 0), // Amount is already in dollars
	};

	return (
		<div className="space-y-4">
			{/* Header */}
			<div className="flex items-center justify-between">
				<div>
					<h1 className="text-2xl font-bold text-zinc-900">Payments</h1>
					<p className="text-sm text-zinc-600 mt-1">
						Track all payment transactions and revenue
					</p>
				</div>
			</div>

			{/* Stats Cards */}
			<div className="grid grid-cols-1 md:grid-cols-4 gap-4">
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					className="p-4 rounded-xl border border-zinc-200 bg-white"
				>
					<div className="flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-zinc-600 mb-1">
								Total Payments
							</p>
							<p className="text-2xl font-bold text-zinc-900">{stats.total}</p>
						</div>
						<DollarSign className="w-8 h-8 text-zinc-400" />
					</div>
				</motion.div>
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ delay: 0.1 }}
					className="p-4 rounded-xl border border-green-200 bg-green-50"
				>
					<div className="flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-green-600 mb-1">
								Successful
							</p>
							<p className="text-2xl font-bold text-green-900">
								{stats.succeeded}
							</p>
						</div>
						<CheckCircle2 className="w-8 h-8 text-green-400" />
					</div>
				</motion.div>
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ delay: 0.2 }}
					className="p-4 rounded-xl border border-red-200 bg-red-50"
				>
					<div className="flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-red-600 mb-1">Failed</p>
							<p className="text-2xl font-bold text-red-900">{stats.failed}</p>
						</div>
						<XCircle className="w-8 h-8 text-red-400" />
					</div>
				</motion.div>
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ delay: 0.3 }}
					className="p-4 rounded-xl border border-yellow-200 bg-yellow-50"
				>
					<div className="flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-yellow-600 mb-1">
								Total Revenue
							</p>
							<p className="text-2xl font-bold text-yellow-900">
								{formatCurrency(stats.totalRevenue)}
							</p>
						</div>
						<DollarSign className="w-8 h-8 text-yellow-400" />
					</div>
				</motion.div>
			</div>

			{/* Filters */}
			<div className="flex items-center gap-4">
				<div className="relative flex-1">
					<Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-zinc-400" />
					<input
						type="text"
						placeholder="Search payments by email, payment ID, or customer ID..."
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						className="w-full pl-10 pr-4 py-2 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-900 text-sm"
					/>
				</div>
				<select
					value={statusFilter}
					onChange={(e) => setStatusFilter(e.target.value)}
					className="px-4 py-2 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-900 text-sm"
				>
					<option value="all">All Status</option>
					<option value="succeeded">Succeeded</option>
					<option value="failed">Failed</option>
					<option value="pending">Pending</option>
				</select>
			</div>

			{/* Table */}
			<div className="border border-zinc-200 rounded-xl overflow-hidden">
				<div className="overflow-x-auto">
					<table className="w-full min-w-[900px]">
						<thead className="bg-zinc-50 border-b border-zinc-200">
							<tr>
								<th
									onClick={() => handleSort("customerName")}
									className="py-3 px-4 text-left text-xs font-semibold text-zinc-700 border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
								>
									<div className="flex items-center">
										Customer
										{getSortIcon("customerName")}
									</div>
								</th>
								<th className="py-3 px-2 text-left text-xs font-semibold text-zinc-700 border-r border-zinc-200 w-20">
									Payment ID
								</th>
								<th
									onClick={() => handleSort("amount")}
									className="py-3 px-4 text-left text-xs font-semibold text-zinc-700 border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
								>
									<div className="flex items-center">
										Amount
										{getSortIcon("amount")}
									</div>
								</th>
								<th
									onClick={() => handleSort("status")}
									className="py-3 px-4 text-left text-xs font-semibold text-zinc-700 border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
								>
									<div className="flex items-center">
										Status
										{getSortIcon("status")}
									</div>
								</th>
								<th
									onClick={() => handleSort("createdAt")}
									className="py-3 px-4 text-left text-xs font-semibold text-zinc-700 border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
								>
									<div className="flex items-center">
										Date
										{getSortIcon("createdAt")}
									</div>
								</th>
								<th
									onClick={() => handleSort("planName")}
									className="py-3 px-4 text-left text-xs font-semibold text-zinc-700 border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
								>
									<div className="flex items-center">
										Plan
										{getSortIcon("planName")}
									</div>
								</th>
								<th className="py-3 px-4 text-left text-xs font-semibold text-zinc-700">
									Actions
								</th>
							</tr>
						</thead>
						<tbody>
							{isLoading ? (
								<tr>
									<td colSpan={7} className="py-8">
										<TableSkeleton rows={5} columns={7} />
									</td>
								</tr>
							) : error ? (
								<tr>
									<td colSpan={7} className="py-8 text-center text-zinc-500">
										Error loading payments. Please try again.
									</td>
								</tr>
							) : filteredPayments.length === 0 ? (
								<tr>
									<td colSpan={7} className="py-8 text-center text-zinc-500">
										{searchQuery || statusFilter !== "all"
											? "No payments found matching your filters."
											: "No payments yet. Payments will appear here after customers subscribe."}
									</td>
								</tr>
							) : (
								sortedPayments.map((payment, index) => (
									<tr
										key={payment.id}
										className={`${
											index === filteredPayments.length - 1
												? ""
												: "border-b border-zinc-200"
										} hover:bg-zinc-50 transition-colors`}
									>
										<td className="py-3 px-4 border-r border-zinc-200">
											<div>
												<div className="font-medium text-sm text-zinc-900">
													{payment.customerName || "N/A"}
												</div>
												<div className="text-xs text-zinc-600 flex items-center gap-1 mt-1">
													<Mail className="w-3 h-3" />
													{payment.customerEmail || "N/A"}
												</div>
											</div>
										</td>
										<td className="py-3 px-2 border-r border-zinc-200 w-20">
											<code
												className="text-xs text-zinc-600 font-mono truncate block"
												title={payment.paymentId || payment.id}
											>
												{payment.paymentId || payment.id}
											</code>
										</td>
										<td className="py-3 px-4 border-r border-zinc-200">
											<span className="font-semibold text-sm text-zinc-900">
												{payment.amount !== null && payment.amount !== undefined
													? formatCurrency(payment.amount, payment.currency)
													: "N/A"}
											</span>
										</td>
										<td className="py-3 px-4 border-r border-zinc-200">
											{getStatusBadge(payment.status)}
										</td>
										<td className="py-3 px-4 border-r border-zinc-200">
											<div className="text-xs text-zinc-600 flex items-center gap-1">
												{formatDate(payment.createdAt)}
											</div>
										</td>
										<td className="py-3 px-4 border-r border-zinc-200">
											<span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-zinc-900 text-white">
												{payment.planName || "Pro"}
											</span>
										</td>
										<td className="py-3 px-4">
											<button
												onClick={() => handleDeleteClick(payment)}
												className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
												title="Delete payment"
											>
												<Trash2 className="w-4 h-4" />
											</button>
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			</div>

			{/* Delete Confirmation Modal */}
			<ConfirmationModal
				isOpen={showDeleteModal}
				onClose={() => {
					setShowDeleteModal(false);
					setPaymentToDelete(null);
				}}
				onConfirm={() => {
					handleDeleteConfirm();
				}}
				title="Delete Payment"
				message={`Are you sure you want to delete payment "${paymentToDelete?.paymentId || paymentToDelete?.id || "Unknown"}"? This action cannot be undone.`}
				confirmText="Delete"
				variant="danger"
			/>
		</div>
	);
};

export default PaymentsTab;
