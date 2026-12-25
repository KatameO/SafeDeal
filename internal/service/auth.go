package service

import (
	"fmt"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
)

func LoginMessage(address, nonce string) string {
	return fmt.Sprintf("SafeDeal local login (127.0.0.1:8080)\nAddress: %s\nNonce: %s", address, nonce)
}

func SignedBy(address, nonce, signature string) bool {
	sig, err := hexutil.Decode(signature)
	if err != nil || len(sig) != 65 {
		return false
	}
	if sig[64] >= 27 {
		sig[64] -= 27
	}
	if sig[64] > 1 {
		return false
	}
	message := LoginMessage(address, nonce)
	digest := crypto.Keccak256([]byte(fmt.Sprintf("\x19Ethereum Signed Message:\n%d%s", len(message), message)))
	key, err := crypto.SigToPub(digest, sig)
	return err == nil && crypto.PubkeyToAddress(*key).Hex() == address
}
