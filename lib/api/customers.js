import { collection, getDocs, query, where, orderBy } from "firebase/firestore";
import { db, auth } from "../../utils/firebase";

const CUSTOMERS_COLLECTION = "customers";

/**
 * Get customer by email
 * @param {string} email - Customer email
 * @returns {Promise<Object|null>} Customer document or null
 */
export const getCustomerByEmail = async (email) => {
	try {
		if (!email) {
			return null;
		}

		// Check if user is authenticated before querying
		if (!auth.currentUser) {
			return null;
		}

		// Normalize email to lowercase for consistent querying
		const normalizedEmail = email.toLowerCase().trim();

		console.log("🔍 getCustomerByEmail - Querying for email:", normalizedEmail);

		const q = query(
			collection(db, CUSTOMERS_COLLECTION),
			where("email", "==", normalizedEmail)
		);
		const querySnapshot = await getDocs(q);

		console.log("🔍 getCustomerByEmail - Query result:", {
			empty: querySnapshot.empty,
			size: querySnapshot.size,
			docs: querySnapshot.docs.map((doc) => ({
				id: doc.id,
				email: doc.data().email,
				status: doc.data().status,
			})),
		});

		if (querySnapshot.empty) {
			console.log("❌ getCustomerByEmail - No documents found");
			return null;
		}

		const customerDoc = querySnapshot.docs[0];
		const customerData = {
			id: customerDoc.id,
			...customerDoc.data(),
		};

		console.log("✅ getCustomerByEmail - Found customer:", {
			id: customerData.id,
			email: customerData.email,
			status: customerData.status,
			planId: customerData.planId,
		});

		return customerData;
	} catch (error) {
		console.error("Error getting customer by email:", error);
		console.error("Error code:", error.code);
		console.error("Error message:", error.message);
		// Don't throw - return null instead to prevent breaking the app
		return null;
	}
};

/**
 * Get customer by customer ID
 * @param {string} customerId - Customer ID from Stripe
 * @returns {Promise<Object|null>} Customer document or null
 */
export const getCustomerById = async (customerId) => {
	try {
		const q = query(
			collection(db, CUSTOMERS_COLLECTION),
			where("customerId", "==", customerId)
		);
		const querySnapshot = await getDocs(q);

		if (querySnapshot.empty) {
			return null;
		}

		const customerDoc = querySnapshot.docs[0];
		return {
			id: customerDoc.id,
			...customerDoc.data(),
		};
	} catch (error) {
		console.error("Error getting customer by ID:", error);
		throw error;
	}
};

/**
 * Convert Firestore Timestamp to ISO string (serializable)
 * @param {any} timestamp - Firestore Timestamp, Date, or null
 * @returns {string|null} ISO string or null
 */
const convertTimestamp = (timestamp) => {
	if (!timestamp) return null;

	// If it's a Firestore Timestamp, convert it
	if (timestamp.toDate && typeof timestamp.toDate === "function") {
		return timestamp.toDate().toISOString();
	}

	// If it's already a Date object
	if (timestamp instanceof Date) {
		return timestamp.toISOString();
	}

	// If it's already a string, return as is
	if (typeof timestamp === "string") {
		return timestamp;
	}

	// Try to convert to Date and then ISO string
	try {
		return new Date(timestamp).toISOString();
	} catch (error) {
		console.error("Error converting timestamp:", error);
		return null;
	}
};

/**
 * Get all customers from Firestore
 * @returns {Promise<Array>} Array of customer documents
 */
export const getAllCustomers = async () => {
	try {
		const q = query(
			collection(db, CUSTOMERS_COLLECTION),
			orderBy("createdAt", "desc")
		);
		const querySnapshot = await getDocs(q);
		const customers = [];

		querySnapshot.forEach((doc) => {
			customers.push({
				id: doc.id,
				...doc.data(),
			});
		});

		return customers;
	} catch (error) {
		// If orderBy fails (e.g., missing index), try without ordering
		try {
			const q = query(collection(db, CUSTOMERS_COLLECTION));
			const querySnapshot = await getDocs(q);
			const customers = [];

			querySnapshot.forEach((doc) => {
				customers.push({
					id: doc.id,
					...doc.data(),
				});
			});

			// Sort manually by createdAt if available
			customers.sort((a, b) => {
				if (!a.createdAt && !b.createdAt) return 0;
				if (!a.createdAt) return 1;
				if (!b.createdAt) return -1;

				const dateA = a.createdAt?.toDate
					? a.createdAt.toDate()
					: new Date(a.createdAt);
				const dateB = b.createdAt?.toDate
					? b.createdAt.toDate()
					: new Date(b.createdAt);
				return dateB - dateA; // Descending order
			});

			return customers;
		} catch (fallbackError) {
			console.error("Error getting customers:", fallbackError);
			throw fallbackError;
		}
	}
};

/**
 * Get customer subscription status
 * @param {string} email - Customer email
 * @returns {Promise<Object>} Subscription status object
 */
export const getCustomerSubscription = async (email) => {
	try {
		if (!email) {
			return {
				isSubscribed: false,
				planName: null,
				planId: null,
				customerId: null,
				status: null,
				expiresAt: null,
			};
		}

		// Check if user is authenticated before querying
		if (!auth.currentUser) {
			return {
				isSubscribed: false,
				planName: null,
				planId: null,
				customerId: null,
				status: null,
				expiresAt: null,
			};
		}

		// Normalize email to lowercase for consistent querying
		const normalizedEmail = email.toLowerCase().trim();

		console.log(
			"🔍 getCustomerSubscription - Searching for email:",
			normalizedEmail
		);
		console.log(
			"🔍 getCustomerSubscription - Auth user:",
			auth.currentUser?.email
		);

		const customer = await getCustomerByEmail(normalizedEmail);

		console.log(
			"🔍 getCustomerSubscription - Customer found:",
			customer
				? {
						id: customer.id,
						email: customer.email,
						status: customer.status,
						planId: customer.planId,
						planName: customer.planName,
						customerId: customer.customerId,
					}
				: "null"
		);

		if (!customer) {
			console.log("❌ getCustomerSubscription - No customer found");
			return {
				isSubscribed: false,
				planName: null,
				planId: null,
				customerId: null,
				status: null,
				expiresAt: null,
			};
		}

		const subscriptionData = {
			isSubscribed: customer.status === "active",
			planName: customer.planName || null,
			planId: customer.planId || null,
			customerId: customer.customerId || null,
			status: customer.status || null,
			expiresAt: convertTimestamp(customer.expiresAt),
		};

		console.log("✅ getCustomerSubscription - Returning:", subscriptionData);
		return subscriptionData;
	} catch (error) {
		console.error("Error getting customer subscription:", error);
		console.error("Error code:", error.code);
		console.error("Error message:", error.message);
		// Return empty subscription data instead of throwing
		return {
			isSubscribed: false,
			planName: null,
			planId: null,
			customerId: null,
			status: null,
			expiresAt: null,
		};
	}
};
