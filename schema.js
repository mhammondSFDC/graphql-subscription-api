// GraphQL Schema — Customer Subscription API
export const typeDefs = `#graphql
  """A customer record with a unique ID, name, and email."""
  type Customer {
    id:    ID!
    name:  String!
    email: String!
  }

  """Root query — fetch the most recently generated customers."""
  type Query {
    customers(limit: Int = 10): [Customer!]!
  }

  """Root mutation — manually trigger a random customer creation."""
  type Mutation {
    generateCustomer: Customer!
  }

  """Root subscription — receive a new Customer every time one is generated."""
  type Subscription {
    customerCreated: Customer!
  }
`;
