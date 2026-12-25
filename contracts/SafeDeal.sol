// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract SafeDeal {
    enum Status { Created, Funded, Shipped, Completed, Disputed, Refunded, Cancelled }
    struct Deal {
        address seller;
        address buyer;
        uint256 amount;
        Status status;
    }

    address public immutable arbiter = msg.sender;
    uint64 public count;
    mapping(uint64 => Deal) public deals;

    event Opened(uint64 id, address seller, address buyer, uint256 amount, string title);
    event Changed(uint64 id, address actor, Status status);

    function create(address buyer, uint256 amount, string calldata title) external {
        require(msg.sender != arbiter && buyer != arbiter, "Arbiter");
        require(buyer != address(0) && buyer != msg.sender, "Buyer");
        require(amount > 0 && bytes(title).length > 0, "Details");
        deals[++count] = Deal(msg.sender, buyer, amount, Status.Created);
        emit Opened(count, msg.sender, buyer, amount, title);
    }

    function cancel(uint64 id) external {
        Deal storage d = deals[id];
        require(msg.sender == d.seller && d.status == Status.Created, "Cannot cancel");
        change(id, Status.Cancelled);
    }

    function fund(uint64 id) external payable {
        Deal storage d = deals[id];
        require(msg.sender == d.buyer && d.status == Status.Created, "Cannot fund");
        require(msg.value == d.amount, "Amount");
        change(id, Status.Funded);
    }

    function ship(uint64 id) external {
        Deal storage d = deals[id];
        require(msg.sender == d.seller && d.status == Status.Funded, "Cannot ship");
        change(id, Status.Shipped);
    }

    function confirm(uint64 id) external {
        Deal storage d = deals[id];
        require(msg.sender == d.buyer && d.status == Status.Shipped, "Cannot confirm");
        settle(id, true);
    }

    function dispute(uint64 id) external {
        Deal storage d = deals[id];
        require(msg.sender == d.seller || msg.sender == d.buyer, "Participant");
        require(d.status == Status.Funded || d.status == Status.Shipped, "Cannot dispute");
        change(id, Status.Disputed);
    }

    function resolve(uint64 id, bool paySeller) external {
        require(msg.sender == arbiter, "Arbiter");
        require(deals[id].status == Status.Disputed, "No dispute");
        settle(id, paySeller);
    }

    function settle(uint64 id, bool paySeller) private {
        Deal storage d = deals[id];
        change(id, paySeller ? Status.Completed : Status.Refunded);
        address recipient = paySeller ? d.seller : d.buyer;
        (bool ok,) = recipient.call{value: d.amount}("");
        require(ok, "Transfer failed");
    }

    function change(uint64 id, Status status) private {
        deals[id].status = status;
        emit Changed(id, msg.sender, status);
    }
}
