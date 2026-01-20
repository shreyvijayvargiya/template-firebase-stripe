import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
	setSubscription,
	clearSubscription,
	setLoading,
} from "../store/slices/subscriptionSlice";
import { getCustomerSubscription } from "../api/customers";
import { getCurrentUserEmail } from "../utils/getCurrentUserEmail";

export const useSubscription = () => {
	const dispatch = useAppDispatch();
	const subscription = useAppSelector((state) => state.subscription);
	const queryClient = useQueryClient();

	// Get current user from React Query cache (shared with Navbar and Pricing page)
	const { data: user } = useQuery({
		queryKey: ["currentUser"],
		enabled: false, // Don't fetch, just read from cache
		staleTime: Infinity,
	});

	// Check if user is authenticated
	const isAuthenticated = !!user;

	const { data: subscriptionData, isLoading } = useQuery({
		queryKey: ["subscription"],
		queryFn: async () => {
			try {
				const email = await getCurrentUserEmail();
				console.log("🔍 useSubscription - User email:", email);
				console.log("🔍 useSubscription - User from cache:", user);
				console.log("🔍 useSubscription - Is authenticated:", isAuthenticated);
				if (!email) {
					console.log("❌ useSubscription - No email found");
					return null;
				}
				const subscription = await getCustomerSubscription(email);
				console.log("🔍 useSubscription - Subscription data:", subscription);
				return subscription;
			} catch (error) {
				console.error("❌ useSubscription - Error fetching subscription:", error);
				return null;
			}
		},
		enabled: isAuthenticated && !!user?.email, // Only run query if user is authenticated and has email
		staleTime: 5 * 60 * 1000, // 5 minutes
		refetchOnWindowFocus: true, // Refetch when window gains focus
		refetchOnMount: true, // Refetch on component mount
	});

	useEffect(() => {
		if (isLoading) {
			dispatch(setLoading(true));
		} else {
			dispatch(setLoading(false));
			if (subscriptionData) {
				dispatch(setSubscription(subscriptionData));
			} else {
				dispatch(clearSubscription());
			}
		}
	}, [subscriptionData, isLoading, dispatch]);

	return {
		...subscription,
		isLoading,
	};
};
