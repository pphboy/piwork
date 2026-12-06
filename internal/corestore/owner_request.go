package corestore

import "context"

// OwnerRequest is the lifetime of one request admitted by the private Core
// listener. Its ID can be recorded for correlation but cannot authorize a
// later request or be reconstructed from a file-job row.
type OwnerRequest struct {
	OwnerID string
	ID      string
	parent  context.Context
}

type ownerRequestKey struct{}

func (s *Store) NewOwnerRequest(parent context.Context) (context.Context, error) {
	if s.ownerID == "" {
		return nil, ErrPrivateOwner
	}
	id, err := newIdentity()
	if err != nil {
		return nil, err
	}
	request := &OwnerRequest{OwnerID: s.ownerID, ID: id, parent: parent}
	return context.WithValue(parent, ownerRequestKey{}, request), nil
}

func CurrentOwnerRequest(ctx context.Context) *OwnerRequest {
	request, _ := ctx.Value(ownerRequestKey{}).(*OwnerRequest)
	return request
}

func (r *OwnerRequest) Valid(owner, id string) bool {
	return r != nil && r.parent != nil && r.parent.Err() == nil && r.OwnerID == owner && r.ID == id
}
