// Q2. Simple Calculator (Switch-Case)
// Write a program using a switch statement that accepts two numbers and an operator 
// (+, -, *, /) and performs the correct operation.

import java.util.Scanner;

public class GP4_5261000444_2 {
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        System.out.print("Enter first number: ");
        byte num1 = input.nextByte();
        System.out.print("Enter the operator (+, -, *, /):  ");
        String operator = input.next();
        System.out.print("Enter second number: ");
        byte num2 = input.nextByte();
        input.close();

        switch(operator){
            case("+"):
            byte sum = (byte)(num1+num2);
            System.out.println(num1+" + "+num2+" = "+sum);
            break;
            case("-"):
            byte ans = (byte)(num1-num2);
            System.out.println(num1+" - "+num2+" = "+ans);
            break;
            case("*"):
            byte prod = (byte)(num1*num2);
            System.out.println(num1+" * "+num2+" = "+prod);
            break;
            case("/"):
            byte div = (byte)(num1/num2);
            System.out.println(num1+" / "+num2+" = "+div);
            break;
            default:
            System.out.println("Invalid parameter");
            break;
        }
    }
}