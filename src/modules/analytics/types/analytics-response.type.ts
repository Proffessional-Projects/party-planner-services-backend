export interface CustomerAnalyticsResponse {
  averageBookings: number;
  totalEvents: number;
  keyMetrics: {
    totalSpent: number;
    favouriteServicesCount: number;
    completedEvents: number;
  };
  newBookings: Array<{
    _id: string;
    listingTitle: string;
    date: Date;
    time: string;
    price: number;
    status: string;
    paymentStatus: string;
    createdAt: Date;
    listingId: {
      _id: string;
      title: string;
      category: string[];
      listingType: string;
    };
    vendorId: {
      _id: string;
      name: string;
      businessName?: string;
    };
  }>;
}

export interface VendorAnalyticsResponse {
  totalCustomers: number;
  repeatCustomers: number;
  averageCLV: number;
  keyMetrics: {
    totalRevenue: number;
    monthlyBookings: number;
    averageRating: number;
    repeatRate: number;
  };
  newBookings: Array<{
    _id: string;
    listingTitle: string;
    date: Date;
    time: string;
    price: number;
    status: string;
    paymentStatus: string;
    createdAt: Date;
    customerId: {
      _id: string;
      name: string;
      email: string;
    };
    listingId: {
      _id: string;
      title: string;
      category: string[];
      listingType: string;
    };
  }>;
}
