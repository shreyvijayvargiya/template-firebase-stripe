import React, { useState, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import Fuse from "fuse.js";
import {
	Plus,
	Trash2,
	X,
	Save,
	Image as ImageIcon,
	Copy,
	FileText,
	ArrowUpDown,
	ArrowUp,
	ArrowDown,
	Search,
} from "lucide-react";
import TiptapEditor from "./TiptapEditor";
import TableSkeleton from "../../../lib/ui/TableSkeleton";
import {
	getAllBlogs,
	createBlog,
	updateBlog,
	deleteBlog,
} from "../../../lib/api/blog";
import { uploadBlogImages } from "../../../lib/api/upload";
import { htmlToMarkdown } from "../../../lib/utils/htmlToMarkdown";
import {
	hasPermission,
	getAllowedActions,
} from "../../../lib/config/roles-config";
import { getCachedUserRole, getUserRole } from "../../../lib/utils/getUserRole";
import { getCurrentUserEmail } from "../../../lib/utils/getCurrentUserEmail";
import AnimatedDropdown from "../../../lib/ui/AnimatedDropdown";
import ConfirmationModal from "../../../lib/ui/ConfirmationModal";
import { toast } from "react-toastify";

const BlogTab = () => {
	const queryClient = useQueryClient();
	const [showBlogModal, setShowBlogModal] = useState(false);
	const [editingBlog, setEditingBlog] = useState(null);
	const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
	const [blogForm, setBlogForm] = useState({
		title: "",
		slug: "",
		author: "",
		status: "draft",
		bannerImage: "",
	});
	const [blogContent, setBlogContent] = useState("");
	const [bannerFile, setBannerFile] = useState(null);
	const [bannerPreview, setBannerPreview] = useState(null);
	const bannerFileInputRef = useRef(null);
	const [sortField, setSortField] = useState("createdAt");
	const [sortDirection, setSortDirection] = useState("desc");
	const [searchQuery, setSearchQuery] = useState("");

	// Modal states
	const [showConfirmModal, setShowConfirmModal] = useState(false);
	const [confirmAction, setConfirmAction] = useState(null);

	// Fetch user role with React Query
	const fetchUserRole = async () => {
		try {
			// Get current user email (from Firebase Auth or localStorage fallback)
			const userEmail = await getCurrentUserEmail();

			console.log("BlogTab: Current user email:", userEmail);

			if (userEmail) {
				// Fetch role from Firestore teams collection using email
				const role = await getUserRole(userEmail, false);
				console.log("BlogTab: Fetched role from teams collection:", role);
				return role;
			} else {
				console.warn("BlogTab: No user email found, using cached role");
				// Fallback to cached role
				return getCachedUserRole();
			}
		} catch (error) {
			console.error("Error fetching user role:", error);
			// Fallback to cached role
			return getCachedUserRole();
		}
	};

	const { data: userRole = "viewer", isLoading: isLoadingRole } = useQuery({
		queryKey: ["userRole"],
		queryFn: fetchUserRole,
		staleTime: 5 * 60 * 1000, // 5 minutes
		cacheTime: 10 * 60 * 1000, // 10 minutes
	});

	// Get allowed actions for blogs
	const allowedActions = getAllowedActions(userRole, "blogs");

	// Fetch blogs with React Query
	const {
		data: blogs = [],
		isLoading,
		error,
	} = useQuery({
		queryKey: ["blogs"],
		queryFn: () => getAllBlogs(),
	});

	// Create blog mutation
	const createBlogMutation = useMutation({
		mutationFn: async (blogData) => {
			// Upload images before creating blog
			const blogDataWithImages = await uploadBlogImages(
				blogData,
				bannerFile,
				null
			);
			return createBlog(blogDataWithImages);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["blogs"] });
			handleCloseModal();
			toast.success("Blog created successfully!");
		},
		onError: (error) => {
			console.error("Error creating blog:", error);
			toast.error("Failed to create blog. Please try again.");
		},
	});

	// Update blog mutation
	const updateBlogMutation = useMutation({
		mutationFn: async ({ id, data }) => {
			// Upload images before updating blog
			const blogDataWithImages = await uploadBlogImages(data, bannerFile, id);
			return updateBlog(id, blogDataWithImages);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["blogs"] });
			handleCloseModal();
			toast.success("Blog updated successfully!");
		},
		onError: (error) => {
			console.error("Error updating blog:", error);
			toast.error("Failed to update blog. Please try again.");
		},
	});

	// Delete blog mutation
	const deleteBlogMutation = useMutation({
		mutationFn: deleteBlog,
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["blogs"] });
			toast.success("Blog deleted successfully!");
		},
		onError: (error) => {
			console.error("Error deleting blog:", error);
			toast.error("Failed to delete blog. Please try again.");
		},
	});

	// Generate slug from title
	const generateSlug = (title) => {
		return title
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/(^-|-$)/g, "");
	};

	// Handle blog form change
	const handleBlogFormChange = (e) => {
		const { name, value } = e.target;
		setBlogForm((prev) => {
			const updated = { ...prev, [name]: value };
			if (name === "title" && !editingBlog) {
				updated.slug = generateSlug(value);
			}
			return updated;
		});
	};

	// Handle banner image upload
	const handleBannerImageChange = (e) => {
		const file = e.target.files[0];
		if (file) {
			if (!file.type.startsWith("image/")) {
				toast.warning("Please select an image file");
				return;
			}
			setBannerFile(file);
			const reader = new FileReader();
			reader.onload = (e) => {
				setBannerPreview(e.target.result);
			};
			reader.readAsDataURL(file);
		}
		e.target.value = "";
	};

	// Remove banner image
	const handleRemoveBanner = () => {
		setBannerFile(null);
		setBannerPreview(null);
		setBlogForm((prev) => ({ ...prev, bannerImage: "" }));
	};

	// Create or update blog
	const handleSaveBlog = async () => {
		if (!blogForm.title || !blogContent) return;

		const blogData = {
			...blogForm,
			content: blogContent,
		};

		if (editingBlog) {
			updateBlogMutation.mutate({ id: editingBlog.id, data: blogData });
		} else {
			createBlogMutation.mutate(blogData);
		}
	};

	// Delete blog
	const handleDeleteBlog = async (id) => {
		setConfirmAction(() => () => deleteBlogMutation.mutate(id));
		setShowConfirmModal(true);
	};

	// Edit blog
	const handleEditBlog = (blog) => {
		// Navigate to editor page instead of opening modal
		window.location.href = `/admin/editor/blog?id=${blog.id}`;
	};

	// Copy HTML content
	const handleCopyHTML = async (content) => {
		try {
			await navigator.clipboard.writeText(content);
			toast.success("HTML content copied to clipboard!");
		} catch (error) {
			console.error("Failed to copy HTML:", error);
			toast.error("Failed to copy HTML content");
		}
	};

	// Copy Markdown content
	const handleCopyMarkdown = async (htmlContent) => {
		try {
			const markdown = htmlToMarkdown(htmlContent);
			await navigator.clipboard.writeText(markdown);
			toast.success("Markdown content copied to clipboard!");
		} catch (error) {
			console.error("Failed to copy Markdown:", error);
			toast.error("Failed to copy Markdown content");
		}
	};

	// Close modal
	const handleCloseModal = () => {
		setShowBlogModal(false);
		setEditingBlog(null);
		setBlogForm({
			title: "",
			slug: "",
			author: "",
			status: "draft",
			bannerImage: "",
		});
		setBlogContent("");
		setBannerFile(null);
		setBannerPreview(null);
		setIsStatusDropdownOpen(false);
	};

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

	// Configure Fuse.js for blog search
	const fuse = useMemo(() => {
		return new Fuse(blogs, {
			keys: ["title", "slug", "author", "status"],
			threshold: 0.3,
			includeScore: true,
		});
	}, [blogs]);

	// Filter blogs by search query using Fuse.js
	const filteredBlogs = useMemo(() => {
		if (!searchQuery.trim()) {
			return blogs;
		}
		return fuse.search(searchQuery).map((result) => result.item);
	}, [searchQuery, fuse, blogs]);

	// Sort blogs
	const sortedBlogs = [...filteredBlogs].sort((a, b) => {
		let aValue, bValue;

		switch (sortField) {
			case "title":
				aValue = (a.title || "").toLowerCase();
				bValue = (b.title || "").toLowerCase();
				break;
			case "author":
				aValue = (a.author || "").toLowerCase();
				bValue = (b.author || "").toLowerCase();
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

	// Format date
	const formatDate = (dateString) => {
		if (!dateString) return "N/A";
		const date = dateString?.toDate
			? dateString.toDate()
			: new Date(dateString);
		return date.toLocaleDateString("en-US", {
			year: "numeric",
			month: "short",
			day: "numeric",
		});
	};

	// Status options
	const statusOptions = [
		{ value: "draft", label: "Draft", color: "bg-yellow-100 text-yellow-800" },
		{
			value: "published",
			label: "Published",
			color: "bg-green-100 text-green-800",
		},
		{
			value: "scheduled",
			label: "Scheduled",
			color: "bg-blue-100 text-blue-800",
		},
	];

	// Handle status select
	const handleStatusSelect = (status) => {
		setBlogForm((prev) => ({ ...prev, status }));
	};

	return (
		<div>
			<div className="flex justify-between items-center mb-4">
				<h2 className="text-xl font-semibold text-zinc-900">Blog Posts</h2>
				{hasPermission(userRole, "blogs", "create") && (
					<motion.a
						whileHover={{ scale: 1.02 }}
						whileTap={{ scale: 0.98 }}
						href="/admin/editor/blog"
						className="flex items-center gap-1.5 bg-zinc-900 text-white px-3 py-1.5 rounded-xl hover:bg-zinc-800 transition-colors text-sm"
					>
						<Plus className="w-3.5 h-3.5" />
						Create Blog
					</motion.a>
				)}
			</div>

			{/* Search */}
			<div className="relative mb-4">
				<Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-zinc-400" />
				<input
					type="text"
					placeholder="Search blogs by title, slug, author, or status..."
					value={searchQuery}
					onChange={(e) => setSearchQuery(e.target.value)}
					className="w-full pl-10 pr-4 py-2 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-900 text-sm"
				/>
			</div>

			<div className="overflow-x-auto border border-zinc-200 rounded-xl">
				<table className="w-full">
					<thead>
						<tr className="border-b border-zinc-200 bg-zinc-50">
							<th
								onClick={() => handleSort("title")}
								className="text-left py-3 px-4 font-semibold text-zinc-700 border-l border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
							>
								<div className="flex items-center">
									Title
									{getSortIcon("title")}
								</div>
							</th>
							<th
								onClick={() => handleSort("author")}
								className="text-left py-3 px-4 font-semibold text-zinc-700 border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
							>
								<div className="flex items-center">
									Author
									{getSortIcon("author")}
								</div>
							</th>
							<th
								onClick={() => handleSort("status")}
								className="text-left py-3 px-4 font-semibold text-zinc-700 border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
							>
								<div className="flex items-center">
									Status
									{getSortIcon("status")}
								</div>
							</th>
							<th
								onClick={() => handleSort("createdAt")}
								className="text-left py-3 px-4 font-semibold text-zinc-700 border-r border-zinc-200 cursor-pointer hover:bg-zinc-100 transition-colors"
							>
								<div className="flex items-center">
									Created
									{getSortIcon("createdAt")}
								</div>
							</th>
							<th className="text-left py-3 px-4 font-semibold text-zinc-700 border-r border-zinc-200">
								Copy
							</th>
							<th className="text-left py-3 px-4 font-semibold text-zinc-700 border-r border-zinc-200">
								Actions
							</th>
						</tr>
					</thead>
					<tbody>
						{isLoading ? (
							<TableSkeleton rows={5} columns={6} />
						) : error ? (
							<tr>
								<td colSpan={6} className="py-8 text-center text-zinc-500">
									Error loading blogs. Please try again.
								</td>
							</tr>
						) : sortedBlogs.length === 0 ? (
							<tr>
								<td colSpan={6} className="py-8 text-center text-zinc-500">
									{searchQuery
										? "No blogs found matching your search."
										: "No blogs found. Create your first blog!"}
								</td>
							</tr>
						) : (
							sortedBlogs.map((blog, index) => (
								<tr
									key={blog.id}
									className={`${
										index === blogs.length - 1 ? "" : "border-b border-zinc-200"
									} hover:bg-zinc-50 transition-colors`}
								>
									<td
										className="py-3 px-4 border-l border-r border-zinc-200 cursor-pointer"
										onClick={() => handleEditBlog(blog)}
									>
										<div className="font-medium text-zinc-900 hover:text-zinc-600 transition-colors">
											{blog.title}
										</div>
										<div className="text-sm text-zinc-500">{blog.slug}</div>
									</td>
									<td className="py-3 px-4 text-zinc-600 border-r border-zinc-200">
										{blog.author}
									</td>
									<td className="py-3 px-4 border-r border-zinc-200">
										<span
											className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
												blog.status === "published"
													? "bg-green-100 text-green-800"
													: blog.status === "scheduled"
														? "bg-blue-100 text-blue-800"
														: "bg-yellow-100 text-yellow-800"
											}`}
										>
											{blog.status}
										</span>
									</td>
									<td className="py-3 px-4 text-sm text-zinc-600 border-r border-zinc-200">
										{formatDate(blog.createdAt)}
									</td>
									<td className="py-3 px-4 border-r border-zinc-200">
										<div className="flex items-center gap-2">
											<motion.button
												whileHover={{ scale: 1.05 }}
												whileTap={{ scale: 0.95 }}
												onClick={(e) => {
													e.stopPropagation();
													handleCopyHTML(blog.content || "");
												}}
												className="p-2 text-zinc-400 hover:text-zinc-600 transition-colors"
												title="Copy HTML"
											>
												<Copy className="w-4 h-4" />
											</motion.button>
											<motion.button
												whileHover={{ scale: 1.05 }}
												whileTap={{ scale: 0.95 }}
												onClick={(e) => {
													e.stopPropagation();
													handleCopyMarkdown(blog.content || "");
												}}
												className="p-2 text-zinc-400 hover:text-purple-600 transition-colors"
												title="Copy Markdown"
											>
												<FileText className="w-4 h-4" />
											</motion.button>
										</div>
									</td>
									<td className="py-3 px-4 border-r border-zinc-200">
										<div className="flex items-center gap-2">
											{/* Always show delete button with confirmation modal */}
											<motion.button
												whileHover={{ scale: 1.05 }}
												whileTap={{ scale: 0.95 }}
												onClick={(e) => {
													e.stopPropagation();
													handleDeleteBlog(blog.id);
												}}
												className="p-2 text-zinc-400 hover:text-red-600 transition-colors"
												title="Delete"
											>
												<Trash2 className="w-4 h-4" />
											</motion.button>
										</div>
									</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>

			{/* Blog Modal */}
			<AnimatePresence>
				{showBlogModal && (
					<motion.div
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
					>
						<motion.div
							initial={{ scale: 0.9, opacity: 0 }}
							animate={{ scale: 1, opacity: 1 }}
							exit={{ scale: 0.9, opacity: 0 }}
							className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col"
						>
							{/* Modal Header */}
							<div className="flex items-center justify-between p-4 border-b border-zinc-200">
								<h3 className="text-lg font-bold text-zinc-900">
									{editingBlog ? "Edit Blog" : "Create Blog"}
								</h3>
								<div className="flex items-center gap-3">
									<motion.button
										whileHover={{ scale: 1.02 }}
										whileTap={{ scale: 0.98 }}
										onClick={handleSaveBlog}
										className="flex items-center gap-2 px-4 py-1.5 text-sm bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl font-medium transition-colors"
									>
										<Save className="w-4 h-4" />
										{editingBlog ? "Update" : "Create"} Blog
									</motion.button>
									<motion.button
										whileHover={{ scale: 1.02 }}
										whileTap={{ scale: 0.98 }}
										onClick={handleCloseModal}
										className="px-4 py-1.5 text-sm text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl font-medium transition-colors"
									>
										Cancel
									</motion.button>
									<button
										onClick={handleCloseModal}
										className="p-2 text-zinc-400 hover:text-zinc-600 transition-colors"
									>
										<X className="w-4 h-4" />
									</button>
								</div>
							</div>

							{/* Modal Body */}
							<div className="flex-1 overflow-y-auto p-4 space-y-4">
								{/* Banner Image */}
								<div>
									<label className="block text-sm font-medium text-zinc-700 mb-2">
										Banner Image
									</label>
									{bannerPreview ? (
										<div className="relative">
											<img
												src={bannerPreview}
												alt="Banner preview"
												className="w-full h-48 object-cover rounded-xl border border-zinc-300"
											/>
											<motion.button
												whileHover={{ scale: 1.05 }}
												whileTap={{ scale: 0.95 }}
												onClick={handleRemoveBanner}
												className="absolute top-2 right-2 p-2 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
												title="Remove banner"
											>
												<X className="w-4 h-4" />
											</motion.button>
										</div>
									) : (
										<div
											onClick={() => bannerFileInputRef.current?.click()}
											className="w-full h-48 border-2 border-dashed border-zinc-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-zinc-400 transition-colors"
										>
											<ImageIcon className="w-12 h-12 text-zinc-400 mb-2" />
											<p className="text-sm text-zinc-600">
												Click to upload banner image
											</p>
											<p className="text-xs text-zinc-500 mt-1">
												Recommended: 1200x600px
											</p>
										</div>
									)}
									<input
										ref={bannerFileInputRef}
										type="file"
										accept="image/*"
										onChange={handleBannerImageChange}
										style={{ display: "none" }}
									/>
								</div>

								<div className="grid grid-cols-2 gap-4">
									<div>
										<label className="block text-sm font-medium text-zinc-700 mb-2">
											Title *
										</label>
										<input
											type="text"
											name="title"
											value={blogForm.title}
											onChange={handleBlogFormChange}
											className="w-full px-4 py-2 border border-zinc-300 rounded-xl focus:ring-2 focus:ring-zinc-500 focus:outline-none"
											placeholder="Blog title"
										/>
									</div>
									<div>
										<label className="block text-sm font-medium text-zinc-700 mb-2">
											Slug *
										</label>
										<input
											type="text"
											name="slug"
											value={blogForm.slug}
											onChange={handleBlogFormChange}
											className="w-full px-4 py-2 border border-zinc-300 rounded-xl focus:ring-2 focus:ring-zinc-500 focus:outline-none"
											placeholder="blog-slug"
										/>
									</div>
								</div>
								<div className="grid grid-cols-2 gap-4">
									<div>
										<label className="block text-sm font-medium text-zinc-700 mb-2">
											Author *
										</label>
										<input
											type="text"
											name="author"
											value={blogForm.author}
											onChange={handleBlogFormChange}
											className="w-full px-4 py-2 border border-zinc-300 rounded-xl focus:ring-2 focus:ring-zinc-500 focus:outline-none"
											placeholder="Author name"
										/>
									</div>
									<div>
										<label className="block text-sm font-medium text-zinc-700 mb-2">
											Status *
										</label>
										<AnimatedDropdown
											isOpen={isStatusDropdownOpen}
											onToggle={() =>
												setIsStatusDropdownOpen(!isStatusDropdownOpen)
											}
											onSelect={handleStatusSelect}
											options={statusOptions}
											value={blogForm.status}
											placeholder="Select status"
										/>
									</div>
								</div>
								<div>
									<label className="block text-sm font-medium text-zinc-700 mb-2">
										Content *
									</label>
									<TiptapEditor
										placeholder="Start writing your blog post... Type / for commands"
										content={blogContent}
										onChange={setBlogContent}
									/>
								</div>
							</div>
						</motion.div>
					</motion.div>
				)}
			</AnimatePresence>

			{/* Confirmation Modal */}
			<ConfirmationModal
				isOpen={showConfirmModal}
				onClose={() => {
					setShowConfirmModal(false);
					setConfirmAction(null);
				}}
				onConfirm={() => {
					if (confirmAction) {
						confirmAction();
					}
					setShowConfirmModal(false);
					setConfirmAction(null);
				}}
				title="Delete Blog"
				message="Are you sure you want to delete this blog? This action cannot be undone."
				confirmText="Delete"
				cancelText="Cancel"
				variant="danger"
			/>
		</div>
	);
};

export default BlogTab;
